package actions

import (
	"contented/pkg/config"
	"contented/pkg/managers"
	"contented/pkg/models"
	"contented/pkg/test_common"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func CreateNamedContainer(name string, t *testing.T, router *gin.Engine) models.Container {
	cfg := config.GetCfg()
	c := &models.Container{
		Total: 1,
		Name:  name,
		Path:  cfg.Dir,
	}
	fqPath, err := test_common.CreateContainerPath(c)
	log.Printf("What is the fqContainer path %s", fqPath)
	if err != nil {
		fmt.Printf("Failed to create path %s with err %s", fqPath, err)
		panic(err)
	}

	return CreateContainer(c, t, router)
}

func CreateContainer(c *models.Container, t *testing.T, router *gin.Engine) models.Container {
	resObj := &models.Container{}
	code, err := PostJson("/api/containers", c, &resObj, router)

	assert.NoError(t, err, "The Post was not a success")
	assert.Greater(t, resObj.ID, int64(0), "A container ID should exist")
	assert.Equal(t, resObj.Name, c.Name, fmt.Sprintf("Did we get a valid object back %s", resObj))
	assert.Equal(t, http.StatusCreated, code, "The http post call was successful")
	return *resObj
}

func TestContainersResourceListMemory(t *testing.T) {
	_, _, router := InitFakeRouterApp(false)
	ValidateContainersListLoaded(t, router)
}

func TestContainersResourceListDB(t *testing.T) {
	_, _, router := InitFakeRouterApp(true)
	cnt1, _ := test_common.GetContentByDirName("dir1")
	cnt2, _ := test_common.GetContentByDirName("dir2")
	CreateContainer(cnt1, t, router)
	CreateContainer(cnt2, t, router)
	ValidateContainersListLoaded(t, router)
}

func ValidateContainersListLoaded(t *testing.T, router *gin.Engine) {
	url := "/api/containers"
	w := httptest.NewRecorder()
	req, _ := http.NewRequest("GET", url, nil)
	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code, fmt.Sprintf("Failed to call %s", url))

	containers := ContainersResponse{}
	json.NewDecoder(w.Body).Decode(&containers)
	assert.NotEmpty(t, containers.Results, "No containers returned from the call")
}

func TestContainersResourceShowMemory(t *testing.T) {
	_, _, router := InitFakeRouterApp(false)
	ValidateContainersShow(t, router)
}

func TestContainersResourceShowDB(t *testing.T) {
	_, _, router := InitFakeRouterApp(true)
	ValidateContainersShow(t, router)
}

func ValidateContainersShow(t *testing.T, router *gin.Engine) {
	name := "ShowTest"
	cnt := CreateNamedContainer(name, t, router)
	defer test_common.CleanupContainer(&cnt)
	assert.NotZero(t, cnt.ID)

	url := fmt.Sprintf("/api/containers/%d", cnt.ID)
	req, _ := http.NewRequest("GET", url, nil)

	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)

	resObj := models.Container{}
	json.NewDecoder(w.Body).Decode(&resObj)
	assert.Equal(t, resObj.Name, name)
}

func TestContainersResourceCreateMemory(t *testing.T) {
	cfg, _, router := InitFakeRouterApp(false)
	ValidateContainersCreate(t, cfg, router)
}

func TestContainersResourceCreateDB(t *testing.T) {
	cfg, _, router := InitFakeRouterApp(true)
	ValidateContainersCreate(t, cfg, router)
}

func ValidateContainersCreate(t *testing.T, cfg *config.DirConfigEntry, router *gin.Engine) {
	cnt := &models.Container{
		Total: 1,
		Name:  "CreateMe",
		Path:  "ShouldGetReset",
	}
	_, pathErr := test_common.CreateContainerPath(cnt)
	assert.NoError(t, pathErr)
	resObj := &models.Container{}
	code, err := PostJson("/api/containers", cnt, resObj, router)
	assert.NoError(t, err, "Failure in creating the container")
	assert.Equal(t, http.StatusCreated, code, "It should be able to create")
	defer test_common.CleanupContainer(cnt)

	assert.Equal(t, resObj.Name, cnt.Name)
	assert.NotZero(t, resObj.ID)

	ctx := test_common.GetContext()
	man := managers.GetManager(ctx)
	check, getErr := man.GetContainer(resObj.ID)
	assert.NoError(t, getErr, "Could not pull back a container from the manager")
	assert.Equal(t, check.Path, cfg.Dir, "It should reset our path")
}

func TestContainersResourceUpdateMemory(t *testing.T) {
	_, _, router := InitFakeRouterApp(false)
	ValidateContainersUpdate(t, router)
}

func TestContainersResourceUpdateDB(t *testing.T) {
	_, _, router := InitFakeRouterApp(true)
	ValidateContainersUpdate(t, router)
}

func ValidateContainersUpdate(t *testing.T, router *gin.Engine) {
	cnt := CreateNamedContainer("Initial", t, router)
	defer test_common.CleanupContainer(&cnt)
	assert.NotZero(t, cnt.ID)
	assert.Equal(t, cnt.Name, "Initial")

	description := "UpdateTest"
	cnt.Description = description

	url := fmt.Sprintf("/api/containers/%d", cnt.ID)
	check := &models.Container{}
	code, err := PutJson(url, cnt, check, router)
	assert.Equal(t, http.StatusOK, code, fmt.Sprintf("Error %s", err))
	assert.Equal(t, description, check.Description, "It should update the description")
}

func TestContainersResourceDestroyMemory(t *testing.T) {
	_, _, router := InitFakeRouterApp(false)
	ValidateContainersDestroy(t, router)
}

func TestContainersResourceDestroyDB(t *testing.T) {
	_, _, router := InitFakeRouterApp(true)
	ValidateContainersDestroy(t, router)
}

func ValidateContainersDestroy(t *testing.T, router *gin.Engine) {
	cnt := CreateNamedContainer("Nuke", t, router)
	defer test_common.CleanupContainer(&cnt)
	assert.Equal(t, cnt.Name, "Nuke")
	assert.NotZero(t, cnt.ID)

	url := fmt.Sprintf("/api/containers/%d", cnt.ID)
	deleteCode, err := DeleteJson(url, router)
	assert.NoError(t, err, "It should delete")
	assert.Equal(t, http.StatusOK, deleteCode, "The delete operation failed")

	check := &models.Container{}
	code, err := GetJson(url, cnt, check, router)
	assert.Error(t, err, "It should be in an error state")
	assert.Equal(t, http.StatusNotFound, code, "It should not get a container back")
}

func TestContainerListSeededMemory(t *testing.T) {
	_, _, router := InitFakeRouterApp(false)
	ValidateContainerListSeeded(t, router, false)
}

func TestContainerListSeededDB(t *testing.T) {
	_, _, router := InitFakeRouterApp(true)
	ValidateContainerListSeeded(t, router, true)
}

func ValidateContainerListSeeded(t *testing.T, router *gin.Engine, seedFixtures bool) {
	if seedFixtures {
		cnt1, _ := test_common.GetContentByDirName("dir1")
		cnt2, _ := test_common.GetContentByDirName("dir2")
		CreateContainer(cnt1, t, router)
		CreateContainer(cnt2, t, router)
	}

	containers := &ContainersResponse{}
	code, err := GetJson("/api/containers", "", containers, router)
	assert.NoError(t, err, "It should not error")
	assert.Equal(t, http.StatusOK, code)
	assert.GreaterOrEqual(t, len(containers.Results), 2, "It should have loaded fixtures or seeded containers")

	var found *models.Container
	for i := range containers.Results {
		if containers.Results[i].Name == "dir2" {
			found = &containers.Results[i]
		}
	}
	assert.NotNil(t, found, "If it had the fixture loaded we should have this name")
	url := fmt.Sprintf("/api/containers/%d/contents", found.ID)
	contents := &ContentsResponse{}
	contentsCode, contentsErr := GetJson(url, "", contents, router)
	assert.NoError(t, contentsErr, "Listing container contents should work")
	assert.Equal(t, http.StatusOK, contentsCode)
}

func TestReadOnlyDenyEditMemory(t *testing.T) {
	cfg, _, router := InitFakeRouterApp(false)
	ValidateReadOnlyDenyEdit(t, cfg, router)
}

func TestReadOnlyDenyEditDB(t *testing.T) {
	cfg, _, router := InitFakeRouterApp(true)
	cnt, _ := test_common.GetContentByDirName("dir1")
	CreateContainer(cnt, t, router)
	ValidateReadOnlyDenyEdit(t, cfg, router)
}

func ValidateReadOnlyDenyEdit(t *testing.T, cfg *config.DirConfigEntry, router *gin.Engine) {
	cfg.ReadOnly = true
	ctx := test_common.GetContext()
	man := managers.GetManager(ctx)

	containers, count, err := man.ListContainersContext()
	assert.NoError(t, err, "It should list containers")
	assert.Greater(t, count, int64(0), "The count should be positive")
	assert.Greater(t, len(*containers), 0, "There should be containers")

	for _, c := range *containers {
		c.Name = "Update Should fail"
		url := fmt.Sprintf("/api/containers/%d", c.ID)
		code, err := PutJson(url, c, &models.Container{}, router)
		assert.Equal(t, http.StatusNotImplemented, code)
		assert.Error(t, err, "It should not work")
	}
}
