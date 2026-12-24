# This is a multi-stage Dockerfile and requires >= Docker 17.05
# https://docs.docker.com/engine/userguide/eng-image/multistage-build/
FROM golang:1.25-alpine AS builder

ENV GOPROXY=https://proxy.golang.org

RUN mkdir -p /src/contented
WORKDIR /src/contented

# Copy the Go Modules manifests
COPY go.mod go.mod
COPY go.sum go.sum

# cache deps before building and copying source so that we don't need to re-download as much
# and so that source changes don't invalidate our downloaded layer
RUN go mod download

ADD . .
RUN go build -o /src/contented/bin/contented ./cmd/app/main.go

#======================================================================================
# Build out the angular and front end code
#======================================================================================
FROM node:20 AS angular

RUN mkdir /contented
WORKDIR /contented
ADD . .

# Clear out any Mac or other OS binaries from an external install
RUN rm -rf public && rm -rf node_modules && mkdir -p public
RUN apt-get update && apt-get install -y rsync && rm -rf /var/lib/apt/lists/*
RUN yarn install
RUN make typescript
RUN make monaco-copy
RUN ls -la /contented/public && ls -la /contented/public/build/index.html

#======================================================================================
# Build out the main hosted container that doesn't have all the build dependencies
#======================================================================================
FROM golang:1.25-alpine
RUN apk add --no-cache bash ca-certificates ffmpeg
RUN mkdir -p /app/contented/
RUN mkdir -p /public/build/
RUN mkdir -p /public/static/
WORKDIR /app/contented
COPY .env .

COPY --from=builder /src/contented/bin/contented /usr/bin/contented
COPY --from=angular /contented/public/build /public/build
COPY --from=angular /contented/public/static /public/static
RUN chmod +x /usr/bin/contented

# Uncomment to run the binary in "production" mode:
# ENV GO_ENV=production

# Bind the app to 0.0.0.0 so it can be seen from outside the container
ENV ADDR=0.0.0.0
EXPOSE 8080

CMD exec /usr/bin/contented
