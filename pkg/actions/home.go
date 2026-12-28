package actions

import (
	"contented/pkg/config"
	"net/http"

	"github.com/gin-gonic/gin"
)

// HomeHandler is a default handler to serve up a home page.
func StatusHandler(c *gin.Context) {
	obj := gin.H{"message": "Contented Is Up"}
	c.JSON(http.StatusOK, obj)
}

func readOnly() bool {
	return config.GetCfg().ReadOnly
}

func AngularIndex(c *gin.Context) {
	c.Header("Cache-Control", "no-cache")
	c.HTML(http.StatusOK, "index.html", nil)
}
