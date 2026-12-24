package actions

import (
	"contented/pkg/config"
	"contented/pkg/models"
	"contented/pkg/test_common"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func CreatePreview(src string, contentID int64, t *testing.T, router *gin.Engine) models.Screen {
	screen := &models.Screen{
		Src:       src,
		ContentID: contentID,
		Idx:       1,
	}
	resObj := &models.Screen{}
	code, err := PostJson("/api/screens", screen, resObj, router)
	assert.NoError(t, err, "It should create a screen")
	assert.Equal(t, http.StatusCreated, code)
	return *resObj
}

func CreateContainerWithVideoContent(t *testing.T, router *gin.Engine) (*models.Container, *models.Content, string) {
	cfg := config.GetCfg()
	srcDir, dstDir, testFile := test_common.Get_VideoAndSetupPaths(cfg)

	cntReq := &models.Container{
		Total: 4,
		Path:  cfg.Dir,
		Name:  filepath.Base(srcDir),
	}
	cnt := CreateContainer(cntReq, t, router)

	contentReq := &models.Content{
		Src:         testFile,
		ContentType: "video/mp4",
		ContainerID: &cnt.ID,
	}
	created := &models.Content{}
	code, err := PostJson("/api/contents", contentReq, created, router)
	assert.NoError(t, err, "Failed to create content")
	assert.Equal(t, http.StatusCreated, code)

	screenName := fmt.Sprintf("%s.screens.001.jpg", testFile)
	screenSrc := filepath.Join(dstDir, screenName)
	assert.NoError(t, os.MkdirAll(dstDir, 0755))
	assert.NoError(t, os.WriteFile(screenSrc, []byte("Totally a screen"), 0644))
	return &cnt, created, screenName
}

func CreateScreenViaAPI(t *testing.T, router *gin.Engine) (*models.Container, *models.Content, *models.Screen) {
	c, mc, screenName := CreateContainerWithVideoContent(t, router)
	ps := CreatePreview(screenName, mc.ID, t, router)
	return c, mc, &ps
}

func initScreensRouter(useDB bool) *gin.Engine {
	if useDB {
		_, _, router := InitFakeRouterApp(true)
		return router
	}
	test_common.InitMemoryFakeAppEmpty()
	return setupRouter()
}

func TestScreensResourceListMemory(t *testing.T) {
	ValidateScreensList(t, initScreensRouter(false))
}

func TestScreensResourceListDB(t *testing.T) {
	ValidateScreensList(t, initScreensRouter(true))
}

func ValidateScreensList(t *testing.T, router *gin.Engine) {
	CreateScreenViaAPI(t, router)
	CreateScreenViaAPI(t, router)

	validate := ScreensResponse{}
	code, err := GetJson("/api/screens", "", &validate, router)
	assert.NoError(t, err, "It should be able to list screens")
	assert.Equal(t, http.StatusOK, code)
	assert.Equal(t, 2, len(validate.Results), "There should be two preview screens")
}

func TestScreensResourceListMediaMemory(t *testing.T) {
	ValidateScreensListMedia(t, initScreensRouter(false))
}

func TestScreensResourceListMediaDB(t *testing.T) {
	ValidateScreensListMedia(t, initScreensRouter(true))
}

func ValidateScreensListMedia(t *testing.T, router *gin.Engine) {
	CreateScreenViaAPI(t, router)
	_, mc1, _ := CreateScreenViaAPI(t, router)
	CreatePreview("A", mc1.ID, t, router)

	url := fmt.Sprintf("/api/contents/%d/screens", mc1.ID)
	validate := ScreensResponse{}
	code, err := GetJson(url, "", &validate, router)
	assert.NoError(t, err, "It should load up screens")
	assert.Equal(t, http.StatusOK, code, "It should get screens back")

	assert.Equal(t, 2, len(validate.Results), "Note we should have only two screens")
	assert.Equal(t, int64(2), validate.Total, "Count should be correct")

	for _, ps := range validate.Results {
		assert.Equal(t, ps.ContentID, mc1.ID, fmt.Sprintf("Failed %s", ps))
		assert.Equal(t, ps.Path, "", fmt.Sprintf("Path visible %s", ps))
	}
}

func TestScreensResourceShowMemory(t *testing.T) {
	ValidateScreensShow(t, initScreensRouter(false))
}

func TestScreensResourceShowDB(t *testing.T) {
	ValidateScreensShow(t, initScreensRouter(true))
}

func ValidateScreensShow(t *testing.T, router *gin.Engine) {
	_, _, ps := CreateScreenViaAPI(t, router)

	url := fmt.Sprintf("/api/screens/%d", ps.ID)
	w := httptest.NewRecorder()
	req, _ := http.NewRequest("GET", url, nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	header := w.Header()
	assert.Equal(t, "image/jpeg", header.Get("Content-Type"))
}

func TestScreensResourceCreateMemory(t *testing.T) {
	ValidateScreensCreate(t, initScreensRouter(false))
}

func TestScreensResourceCreateDB(t *testing.T) {
	ValidateScreensCreate(t, initScreensRouter(true))
}

func ValidateScreensCreate(t *testing.T, router *gin.Engine) {
	_, mc, screenName := CreateContainerWithVideoContent(t, router)
	ps := CreatePreview(screenName, mc.ID, t, router)
	assert.Equal(t, ps.Src, screenName)

	validate := ScreensResponse{}
	url := fmt.Sprintf("/api/contents/%d/screens", mc.ID)
	code, err := GetJson(url, "", &validate, router)
	assert.NoError(t, err)
	assert.Equal(t, http.StatusOK, code)
	assert.Equal(t, 1, len(validate.Results), "There should be a screen for the content")
}

func TestScreensResourceUpdateMemory(t *testing.T) {
	ValidateScreensUpdate(t, initScreensRouter(false))
}

func TestScreensResourceUpdateDB(t *testing.T) {
	ValidateScreensUpdate(t, initScreensRouter(true))
}

func ValidateScreensUpdate(t *testing.T, router *gin.Engine) {
	_, _, ps := CreateScreenViaAPI(t, router)
	ps.Src = "UP"

	resObj := models.Screen{}
	url := fmt.Sprintf("/api/screens/%d", ps.ID)
	code, err := PutJson(url, ps, &resObj, router)
	assert.NoError(t, err, "It should update")
	assert.Equal(t, http.StatusOK, code, fmt.Sprintf("It should update %s", err))
	assert.Equal(t, ps.Src, resObj.Src, "It should have updated")
}

func TestScreensResourceDestroyMemory(t *testing.T) {
	ValidateScreensDestroy(t, initScreensRouter(false))
}

func TestScreensResourceDestroyDB(t *testing.T) {
	ValidateScreensDestroy(t, initScreensRouter(true))
}

func ValidateScreensDestroy(t *testing.T, router *gin.Engine) {
	_, _, ps := CreateScreenViaAPI(t, router)
	assert.Greater(t, ps.ID, int64(0), "It should create an entry")

	url := fmt.Sprintf("/api/screens/%d", ps.ID)
	code, err := DeleteJson(url, router)
	assert.Equal(t, http.StatusOK, code)
	assert.NoError(t, err, "It should delete ok")

	check := models.Screen{}
	getCode, getErr := GetJson(url, "", &check, router)
	assert.Error(t, getErr)
	assert.Equal(t, http.StatusNotFound, getCode)
}

func TestScreensResourceCannotCreate(t *testing.T) {
	_, _, router := InitFakeRouterApp(false)
	ps := &models.Screen{
		Src: "ThisShouldBail",
		Idx: 1,
	}

	resObj := models.Screen{}
	code, err := PostJson("/api/screens", ps, &resObj, router)
	assert.NotEqual(t, http.StatusCreated, code)
	assert.Error(t, err, "It Should error on post")
}
