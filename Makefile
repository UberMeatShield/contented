.DEFAULT_GOAL := build
DIR ?= $(shell echo `pwd`/mocks/content/)
TAG_FILE ?= $(shell echo `pwd`/mocks/content/dir2/tags.txt)
GO_ENV ?= development

GOOS ?= darwin 
GOARCH ?= arm64

# Golang and yarn need to be on the system. They will do the rest
.PHONY: install
install:
	go mod download
	yarn install

# This should be the most common development experience (but a little awkward based on docker)
.PHONY: setup
setup:
	make db-reset
	make tags
	make db-populate
	make preview
	make typescript
	make monaco-copy
	make dev

# Build the container that can run the application using Gorm, Gin and defaulting to memory DB 
.PHONY: build
build:
	docker build -f Dockerfile -t contented:latest .

# Start up the contented server (todo: Missing javascript should be a warning not a failure?)
.PHONY: dev
dev:
	export DIR=$(DIR) TAG_FILE=$(TAG_FILE) && go run cmd/app/main.go

# Tests share global config, memory storage, Postgres, and DIR, so packages run
# sequentially. Utils tests do the slow ffmpeg preview/encode work.
# Prefer test-fast for ordinary Go checks. Run test-media as well when media
# code changed (pkg/utils preview, encode, ffmpeg, duplicate detection).
.PHONY: test
test: test-fast test-media

.PHONY: test-fast
test-fast:
	export GO_ENV=test && export DIR=$(DIR) && go run gotest.tools/gotestsum@latest --format testname ./pkg/worker
	export GO_ENV=test && export DIR=$(DIR) && go run gotest.tools/gotestsum@latest --format testname ./pkg/models
	export GO_ENV=test && export DIR=$(DIR) && go run gotest.tools/gotestsum@latest --format testname ./pkg/managers
	export GO_ENV=test && export DIR=$(DIR) && go run gotest.tools/gotestsum@latest --format testname ./pkg/actions

.PHONY: test-media
test-media:
	export GO_ENV=test && export DIR=$(DIR) && go run gotest.tools/gotestsum@latest --format testname ./pkg/utils

# Check H.265 encoding on a machine with an NVIDIA card and an ffmpeg that has hevc_nvenc.
.PHONY: test-nvidia
test-nvidia:
	export GO_ENV=test && export DIR=$(DIR) && export TEST_NVIDIA=true && go test ./pkg/utils -count=1 -v -run Test_NvidiaEncoding

# Report known vulnerabilities in Go dependencies. The scanner has to be built with the go.mod toolchain.
.PHONY: vulncheck
vulncheck:
	GOTOOLCHAIN=$$(go env GOVERSION) go run golang.org/x/vuln/cmd/govulncheck@latest ./...

.PHONY: ngdev
ngdev:
	yarn run ng build contented --configuration=dev --watch=true --base-href /public/build/

.PHONY: ngtest
ngtest:
	make monaco-copy
	yarn run ng test

# Browser checks for the Monaco editor and page loads. Needs Google Chrome, make typescript and a running make dev.
.PHONY: ui-check
ui-check:
	node devops/ui-check.mjs

# Often a run with eslint --fix will actually handle just about everything
.PHONY: lint
lint:
	yarn run lint --fix

# Typically you want a different window doing your jsbuilds nd golang stuff for sanity
.PHONY: typescript
typescript:
	yarn run ng build contented --configuration=production --watch=false --base-href /public/build/

.PHONY: db-reset
db-reset:
	export GO_ENV=$(GO_ENV) && export DIR=$(DIR) && go run ./cmd/scripts/main.go --action reset

.PHONY: db-populate
db-populate:
	export GO_ENV=$(GO_ENV) && export DIR=$(DIR) && go run ./cmd/scripts/main.go --action populate

.PHONY: preview
preview:
	export GO_ENV=$(GO_ENV) && export DIR=$(DIR) && go run ./cmd/scripts/main.go --action preview

.PHONY: encode
encode:
	export GO_ENV=$(GO_ENV) && export DIR=$(DIR) && go run ./cmd/scripts/main.go --action encode

.PHONY: find-dupes
find-dupes:
	export GO_ENV=$(GO_ENV) && export DIR=$(DIR) && go run ./cmd/scripts/main.go --action duplicates

# Read from a tag file and import the tags to the DB
.PHONY: tags
tags:
	export GO_ENV=$(GO_ENV) && export DIR=$(DIR) && export TAG_FILE=$(TAG_FILE) && go run ./cmd/scripts/main.go --action tags

.PHONY: clean
clean:
	rm -rf ./public/*
	rm -rf ./build/*

# We do not need the full Monaco editor in the deployment or container but these files are required.
.PHONY: monaco-copy
monaco-copy:
	mkdir -p ./public/static/monaco/min/vs/base/common/worker
	mkdir -p ./public/static/monaco/min/vs/base/worker
	mkdir -p ./public/static/monaco/min/vs/editor
	mkdir -p ./public/static/monaco/min/vs/base/browser/ui/codicons/codicon/

	rsync -u ./node_modules/monaco-editor/min/vs/loader.js ./public/static/monaco/min/vs/
	rsync -u ./node_modules/monaco-editor/min/vs/editor/editor.main.js ./public/static/monaco/min/vs/editor/
	rsync -u ./node_modules/monaco-editor/min/vs/editor/editor.main.css ./public/static/monaco/min/vs/editor/
	rsync -u ./node_modules/monaco-editor/min/vs/base/worker/workerMain.js ./public/static/monaco/min/vs/base/worker/
	rsync -u ./node_modules/monaco-editor/min/vs/editor/editor.main.css ./public/static/monaco/min/vs/editor/
	rsync -u ./node_modules/monaco-editor/min/vs/base/browser/ui/codicons/codicon/codicon.ttf ./public/static/monaco/min/vs/base/browser/ui/codicons/codicon/
	# nls no longer needed somehow?
	#rsync -u ./node_modules/monaco-editor/min/vs/editor/editor.main.nls.js public/static/monaco/min/vs/editor
	#rsync -u ./node_modules/monaco-editor/min/vs/base/common/worker/simpleWorker.nls.js ./public/static/monaco/min/vs/base/common/worker/



.PHONY: build-linux
build-linux:
	GOOS=linux GOARCH=amd64 make bundle

.PHONY: build-mac
build-mac:
	GOOS=darwin GOARCH=arm64 make bundle

# Get a single bundle file built out that could be uploaded to S3 and used to run the app
.PHONY: bundle
bundle:
	make clean
	make install
	mkdir -p ./build/bundle
	go build -o ./build/bundle/contented cmd/app/main.go
	go build -o ./build/bundle/contented-tools cmd/scripts/main.go
	make monaco-copy
	make typescript
	rsync -urv ./public build/bundle
	tar -cvzf contented.build.tar.gz build/*
	mv contented.build.tar.gz build/
