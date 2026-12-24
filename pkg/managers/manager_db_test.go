package managers

import (
	"contented/pkg/models"
	"contented/pkg/test_common"
	"testing"

	"github.com/stretchr/testify/assert"
	"gorm.io/gorm"
)

func TestDbManagerTagSearch(t *testing.T) {
	models.ResetDB(models.InitGorm(false))
	cfg, _ := test_common.InitFakeApp(true)
	man := GetManagerTestSuite(cfg)
	ManagersTagSearchValidation(t, man)
}

func TestManagerDBSearchScreens(t *testing.T) {
	cfg, db := test_common.InitFakeApp(true)

	man := ContentManagerDB{cfg: cfg}
	man.GetConnection = func() *gorm.DB {
		return db
	}

	mc1 := models.Content{Src: "1", Preview: "one", ContentType: "video/mp4"}
	mc2 := models.Content{Src: "2", Preview: "none", ContentType: "video/mp4"}
	mc3 := models.Content{Src: "3", Preview: "none", ContentType: "video/mp4"}
	mc4 := models.Content{Src: "4", Preview: "none", ContentType: "image/png"}
	mc5 := models.Content{Src: "No Previews", Preview: "none", ContentType: "video/mp4"}
	man.CreateContent(&mc1)
	man.CreateContent(&mc2)
	man.CreateContent(&mc3)
	man.CreateContent(&mc4)
	man.CreateContent(&mc5)

	p1 := models.Screen{Src: "fake1.screen", Idx: 1, ContentID: mc1.ID}
	p2 := models.Screen{Src: "fake2.screen", Idx: 1, ContentID: mc2.ID}
	p3 := models.Screen{Src: "fake3.screen1", Idx: 1, ContentID: mc3.ID}
	p4 := models.Screen{Src: "fake3.screen2", Idx: 1, ContentID: mc3.ID}
	p5 := models.Screen{Src: "ShouldNotLoadContentIsImage", Idx: 1, ContentID: mc4.ID}
	man.CreateScreen(&p1)
	man.CreateScreen(&p2)
	man.CreateScreen(&p3)
	man.CreateScreen(&p4)
	man.CreateScreen(&p5)

	content := models.Contents{mc1, mc3, mc4, mc5}
	screens, s_err := man.LoadRelatedScreens(&content)
	assert.NoError(t, s_err, "It shouldn't error out")
	assert.NotNil(t, screens, "No screens were returned")
	assert.Equal(t, 2, len(screens), "It should load all the screens but only two of these have screens")

	assert.Equal(t, 1, len(screens[mc1.ID]), "MC1 has 1 screen")
	assert.Equal(t, 2, len(screens[mc3.ID]), "MC3 has 2 screens")

	content_2 := models.Contents{mc2, mc4}
	screens_2, s2_err := man.LoadRelatedScreens(&content_2)
	assert.NoError(t, s2_err, "It shouldn't error out")
	assert.Equal(t, 1, len(screens_2), "It should load all the screens for mc2 but EXCLUDE mc4")
}
