package managers

import (
	"contented/pkg/config"
	"contented/pkg/models"
	"contented/pkg/test_common"
	"fmt"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
)

func setupSharedManager(useDB bool) ContentManager {
	if useDB {
		cfg, _ := test_common.InitFakeApp(true)
		return GetManagerTestSuite(cfg)
	}
	cfg := test_common.InitMemoryFakeAppEmpty()
	cfg.UseDatabase = false
	config.SetCfg(*cfg)
	return GetManagerTestSuite(cfg)
}

func seedDirViaManager(t *testing.T, man ContentManager, dirName string) (*models.Container, models.Contents) {
	cnt, contents := test_common.GetContentByDirName(dirName)
	cnt.ID = 0
	assert.NoError(t, man.CreateContainer(cnt), fmt.Sprintf("Failed to create container %s", dirName))
	assert.Greater(t, cnt.ID, int64(0), "Created container should have an ID")

	created := models.Contents{}
	for _, mc := range contents {
		mc.ID = 0
		mc.ContainerID = &cnt.ID
		assert.NoError(t, man.CreateContent(&mc), fmt.Sprintf("Failed to create content %s", mc.Src))
		created = append(created, mc)
	}
	return cnt, created
}

func TestSharedManagerReadOnlyMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerReadOnly(t, man)
}

func TestSharedManagerReadOnlyDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerReadOnly(t, man)
}

func ValidateManagerReadOnly(t *testing.T, man ContentManager) {
	assert.True(t, man.CanEdit(), "It should be able to edit")
	cfg := man.GetCfg()
	cfg.ReadOnly = true
	config.SetCfg(*cfg)
	assert.False(t, man.CanEdit(), "Read-only mode should disable edits")
}

func TestSharedManagerListAndSearchMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerListAndSearch(t, man)
}

func TestSharedManagerListAndSearchDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerListAndSearch(t, man)
}

func ValidateManagerListAndSearch(t *testing.T, man ContentManager) {
	cnt1, content1 := seedDirViaManager(t, man, "dir1")
	cnt2, content2 := seedDirViaManager(t, man, "dir2")
	assert.Equal(t, 12, len(content1), "dir1 fixture count")
	assert.Greater(t, len(content2), 1, "dir2 should have content")

	cnts, count, err := man.SearchContainers(ContainerQuery{Search: "dir1", Page: 1, PerPage: 2})
	assert.NoError(t, err)
	assert.Equal(t, 1, len(*cnts), "Search should return only dir1")
	assert.Equal(t, int64(1), count)

	listed, listedCount, listErr := man.ListContent(ContentQuery{PerPage: 14, ContainerID: strconv.FormatInt(cnt1.ID, 10)})
	assert.NoError(t, listErr)
	assert.Equal(t, 12, len(*listed))
	assert.Equal(t, int64(12), listedCount)

	paged, pagedCount, _ := man.ListContent(ContentQuery{PerPage: 3, ContainerID: strconv.FormatInt(cnt1.ID, 10)})
	assert.Equal(t, 3, len(*paged), "Pagination should limit the page")
	assert.Equal(t, int64(12), pagedCount, "Count should ignore page size")

	large, _, largeErr := man.SearchContent(ContentQuery{Search: "Large", Page: 1, PerPage: 20})
	assert.NoError(t, largeErr)
	assert.Equal(t, 3, len(*large), "dir1 has 3 names matching Large")

	donut, donutTotal, donutErr := man.SearchContent(ContentQuery{Search: "donut", Page: 1, PerPage: 10})
	assert.NoError(t, donutErr)
	assert.Equal(t, int64(1), donutTotal)
	assert.Equal(t, 1, len(*donut))

	vids, vidTotal, vidErr := man.SearchContent(ContentQuery{Page: 1, PerPage: 40, ContentType: "video"})
	assert.NoError(t, vidErr)
	assert.Equal(t, int64(1), vidTotal, "Only dir2 donut is a video in this seed")
	assert.Equal(t, 1, len(*vids))

	found, foundCount, foundErr := man.SearchContent(ContentQuery{
		Search:      content1[1].Src,
		PerPage:     10,
		ContainerID: strconv.FormatInt(cnt1.ID, 10),
	})
	assert.NoError(t, foundErr)
	assert.Equal(t, 1, len(*found))
	assert.Equal(t, int64(1), foundCount)

	_, missingCount, missingErr := man.SearchContent(ContentQuery{Search: "blah", ContainerID: strconv.FormatInt(cnt1.ID, 10)})
	assert.NoError(t, missingErr)
	assert.Equal(t, int64(0), missingCount)

	_, otherCntCount, otherErr := man.SearchContent(ContentQuery{
		Search:      content1[1].Src,
		ContainerID: strconv.FormatInt(cnt2.ID, 10),
	})
	assert.NoError(t, otherErr)
	assert.Equal(t, int64(0), otherCntCount, "Content from dir1 should not appear in dir2")
}

func TestSharedManagerTagsMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerTags(t, man)
}

func TestSharedManagerTagsDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerTags(t, man)
}

func ValidateManagerTags(t *testing.T, man ContentManager) {
	assert.NoError(t, man.CreateTag(&models.Tag{ID: "A"}))
	assert.NoError(t, man.CreateTag(&models.Tag{ID: "B"}))

	tags, total, err := man.ListAllTags(TagQuery{PerPage: 3})
	assert.NoError(t, err)
	assert.Equal(t, int64(2), total)
	assert.Equal(t, 2, len(*tags))

	tag, getErr := man.GetTag("A")
	assert.NoError(t, getErr)
	tag.Description = "updated"
	assert.NoError(t, man.UpdateTag(tag))

	deleted, delErr := man.DestroyTag("A")
	assert.NoError(t, delErr)
	assert.NotNil(t, deleted)

	remaining, remainingTotal, remErr := man.ListAllTags(TagQuery{PerPage: 3})
	assert.NoError(t, remErr)
	assert.Equal(t, int64(1), remainingTotal)
	assert.Equal(t, 1, len(*remaining))
}

func TestSharedManagerTagAssignmentMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerTagAssignment(t, man)
}

func TestSharedManagerTagAssignmentDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerTagAssignment(t, man)
}

func ValidateManagerTagAssignment(t *testing.T, man ContentManager) {
	assert.NoError(t, man.CreateTag(&models.Tag{ID: "aws"}))
	assert.NoError(t, man.CreateTag(&models.Tag{ID: "donut"}))
	seedDirViaManager(t, man, "dir2")

	tags, total, err := man.ListAllTags(TagQuery{PerPage: 10})
	assert.NoError(t, err)
	assert.Equal(t, int64(2), total)

	assert.NoError(t, AssignTagsAndUpdate(man, *tags))
	contents, taggedTotal, searchErr := man.SearchContent(ContentQuery{Tags: []string{"aws", "donut"}})
	assert.NoError(t, searchErr)
	assert.Equal(t, 2, len(*contents), fmt.Sprintf("Filename tag assignment should match two files %s", contents))
	assert.Equal(t, int64(2), taggedTotal)
}

func TestSharedManagerAssociateTagsMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerAssociateTags(t, man)
}

func TestSharedManagerAssociateTagsDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerAssociateTags(t, man)
}

func ValidateManagerAssociateTags(t *testing.T, man ContentManager) {
	t1 := models.Tag{ID: "A"}
	t2 := models.Tag{ID: "B"}
	assert.NoError(t, man.CreateTag(&t1))
	assert.NoError(t, man.CreateTag(&t2))

	mc := models.Content{Src: "A", Preview: "p", ContentType: "video", NoFile: true}
	mc.Tags = models.Tags{t1, t2}
	assert.NoError(t, man.CreateContent(&mc))
	assert.Greater(t, mc.ID, int64(0))

	screen := models.Screen{Src: "screen1", ContentID: mc.ID}
	assert.NoError(t, man.CreateScreen(&screen))
	mc.Screens = models.Screens{screen}
	assert.NoError(t, man.UpdateContent(&mc))

	screens, count, screenErr := man.ListScreens(ScreensQuery{ContentID: strconv.FormatInt(mc.ID, 10)})
	assert.NoError(t, screenErr)
	assert.Equal(t, 1, len(*screens))
	assert.Equal(t, int64(1), count)

	loaded, loadErr := man.GetContent(mc.ID)
	assert.NoError(t, loadErr)
	assert.Equal(t, 2, len(loaded.Tags), "Created content should keep associated tags")

	t3 := models.Tag{ID: "C"}
	assert.NoError(t, man.CreateTag(&t3))
	assert.NoError(t, man.AssociateTagByID(t3.ID, mc.ID))
	updated, updateErr := man.GetContent(mc.ID)
	assert.NoError(t, updateErr)
	assert.Equal(t, 3, len(updated.Tags))
}

func TestSharedManagerScreensMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerScreens(t, man)
}

func TestSharedManagerScreensDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerScreens(t, man)
}

func ValidateManagerScreens(t *testing.T, man ContentManager) {
	mc1 := models.Content{Src: "A", Preview: "p", ContentType: "video", NoFile: true}
	mc2 := models.Content{Src: "B", Preview: "p", ContentType: "video", NoFile: true}
	mc3 := models.Content{Src: "C", Preview: "p", ContentType: "video", NoFile: true}
	assert.NoError(t, man.CreateContent(&mc1))
	assert.NoError(t, man.CreateContent(&mc2))
	assert.NoError(t, man.CreateContent(&mc3))

	assert.NoError(t, man.CreateScreen(&models.Screen{Src: "fake1", Idx: 0, ContentID: mc1.ID}))
	assert.NoError(t, man.CreateScreen(&models.Screen{Src: "fake2.png", Idx: 1, ContentID: mc1.ID}))
	assert.NoError(t, man.CreateScreen(&models.Screen{Src: "fake3.png", Idx: 1, ContentID: mc2.ID}))

	mc1Screens, mc1Count, err := man.ListScreens(ScreensQuery{ContentID: strconv.FormatInt(mc1.ID, 10)})
	assert.NoError(t, err)
	assert.Equal(t, 2, len(*mc1Screens))
	assert.Equal(t, int64(2), mc1Count)

	mc2Screens, mc2Count, mc2Err := man.ListScreens(ScreensQuery{ContentID: strconv.FormatInt(mc2.ID, 10)})
	assert.NoError(t, mc2Err)
	assert.Equal(t, 1, len(*mc2Screens))
	assert.Equal(t, int64(1), mc2Count)

	extra := models.Screen{Src: "fake4.png", Idx: 1, ContentID: mc2.ID}
	assert.NoError(t, man.CreateScreen(&extra))
	got, getErr := man.GetScreen(extra.ID)
	assert.NoError(t, getErr)
	assert.Equal(t, extra.Src, got.Src)

	got.Src = "updated.png"
	assert.NoError(t, man.UpdateScreen(got))
	updated, updErr := man.GetScreen(extra.ID)
	assert.NoError(t, updErr)
	assert.Equal(t, "updated.png", updated.Src)

	_, delErr := man.DestroyScreen(extra.ID)
	assert.NoError(t, delErr)
	_, missingErr := man.GetScreen(extra.ID)
	assert.Error(t, missingErr)
}

func TestSharedManagerCRUMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerCRU(t, man)
}

func TestSharedManagerCRUDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerCRU(t, man)
}

func ValidateManagerCRU(t *testing.T, man ContentManager) {
	cfg := man.GetCfg()
	c := models.Container{Path: cfg.Dir, Name: "A"}
	c2 := models.Container{Path: cfg.Dir, Name: "B"}
	_, err := test_common.CreateContainerPath(&c)
	assert.NoError(t, err)
	_, err = test_common.CreateContainerPath(&c2)
	assert.NoError(t, err)
	defer test_common.CleanupContainer(&c)
	defer test_common.CleanupContainer(&c2)

	assert.NoError(t, man.CreateContainer(&c))
	assert.NoError(t, man.CreateContainer(&c2))
	got, getErr := man.GetContainer(c.ID)
	assert.NoError(t, getErr)
	assert.Equal(t, c.Path, got.Path)

	content1 := models.Content{Src: "content1", ContainerID: &c.ID, NoFile: true}
	content2 := models.Content{Src: "content2", ContainerID: &c.ID, NoFile: true}
	assert.NoError(t, man.CreateContent(&content1))
	assert.NoError(t, man.CreateContent(&content2))

	content1.Src = "updated"
	assert.NoError(t, man.UpdateContent(&content1))
	updated, updErr := man.GetContent(content1.ID)
	assert.NoError(t, updErr)
	assert.Equal(t, "updated", updated.Src)

	s1 := models.Screen{Path: "A", Src: "a.txt", ContentID: content1.ID}
	s2 := models.Screen{Path: "B", Src: "b.txt", ContentID: content2.ID}
	assert.NoError(t, man.CreateScreen(&s1))
	assert.NoError(t, man.CreateScreen(&s2))

	screens, count, screenErr := man.ListScreens(ScreensQuery{ContentID: strconv.FormatInt(content1.ID, 10)})
	assert.NoError(t, screenErr)
	assert.Equal(t, 1, len(*screens))
	assert.Equal(t, int64(1), count)

	s1.Path = "C"
	assert.NoError(t, man.UpdateScreen(&s1))
	checked, checkErr := man.GetScreen(s1.ID)
	assert.NoError(t, checkErr)
	assert.Equal(t, "C", checked.Path)
}

func TestSharedManagerIllegalContainersMemory(t *testing.T) {
	man := setupSharedManager(false)
	ValidateManagerIllegalContainers(t, man)
}

func TestSharedManagerIllegalContainersDB(t *testing.T) {
	man := setupSharedManager(true)
	ValidateManagerIllegalContainers(t, man)
}

func ValidateManagerIllegalContainers(t *testing.T, man ContentManager) {
	cfg := man.GetCfg()
	notUnderDir := models.Container{Name: "ssl", Path: "/etc"}
	assert.Error(t, man.CreateContainer(&notUnderDir), "Not under the configured directory, rejected")

	upAccess := models.Container{Name: "../../.ssh/", Path: cfg.Dir}
	assert.Error(t, man.CreateContainer(&upAccess), "No up access allowed in names")

	multiLevelDownOk := models.Container{Name: "screens/screens_sub_dir", Path: cfg.Dir}
	assert.NoError(t, man.CreateContainer(&multiLevelDownOk), "This should exist in the mock data")

	knownDirOk := models.Container{Name: "dir2", Path: cfg.Dir}
	assert.NoError(t, man.CreateContainer(&knownDirOk), "This directory should be ok")
	knownDirOk.Name = "NowInvalid"
	_, err := man.UpdateContainer(&knownDirOk)
	assert.Error(t, err, "It should not allow this invalid directory")
}
