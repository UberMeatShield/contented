package actions

import (
	"contented/pkg/config"
	"fmt"
	"html/template"
	"net/http"

	"github.com/gin-gonic/gin"
)

// ENV is used to help switch settings based on where the
// application is being run. Default is "development".
var ENV = config.GetEnvString("GO_ENV", "development")

// Setup the application
func GinApp(r *gin.Engine) {
	SetupRoutes(r)
	SetupStatic(r)
	SetupWorkers()
}

func SetupStatic(r *gin.Engine) {
	// Provide the ability to load static resources, this can be a little annoying as the serve
	// path in tests needs to be configured as ../ and running in prod needs just ./
	cfg := config.GetCfg()
	r.SetFuncMap(template.FuncMap{"readOnly": readOnly})
	r.LoadHTMLGlob(fmt.Sprintf("%s/*.html", cfg.StaticResourcePath))
	r.StaticFS("/public/build", http.Dir(cfg.StaticResourcePath))
	r.StaticFS("/public/css", http.Dir(cfg.StaticResourcePath))
	r.StaticFS("/public/static", http.Dir(cfg.StaticLibraryPath))
}

// API reads must be side-effect free. Keep write protection at the route
// boundary so new task handlers cannot bypass it by using a plain manager.
func readOnlyAPI(c *gin.Context) {
	switch c.Request.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
	default:
		if config.GetCfg().ReadOnly {
			c.AbortWithStatusJSON(http.StatusNotImplemented, gin.H{"error": "Contented is read-only"})
		}
	}
}

func editablePage(c *gin.Context) {
	if config.GetCfg().ReadOnly {
		c.AbortWithStatus(http.StatusNotFound)
	}
}

func SetupRoutes(r *gin.Engine) {
	// For LB pings etc.
	r.GET("/status", StatusHandler)

	// Host the index.html, also assume that all angular UI routes are going to be under contented
	// Cannot figure out how to just let AngularIndex handle EVERYTHING under ui/*/*
	r.GET("/", AngularIndex)
	r.GET("/ui/browse/:path", AngularIndex)
	r.GET("/ui/browse/:path/:idx", AngularIndex)
	r.GET("/ui/content/:id", AngularIndex)
	r.GET("/ui/search", AngularIndex)
	r.GET("/ui/video", AngularIndex)
	r.GET("/ui/splash", AngularIndex)
	admin := r.Group("/admin_ui", editablePage)
	admin.GET("/editor_content/:id", AngularIndex)
	admin.GET("/tasks", AngularIndex)
	admin.GET("/containers", AngularIndex)
	admin.GET("/search", AngularIndex)

	api := r.Group("/api", readOnlyAPI)

	// Search endpoints
	api.GET("/search/contents", SearchHandler)
	api.GET("/search/containers", SearchContainersHandler)

	// Downloads and basic rendering of content
	api.GET("/preview/:id", PreviewHandler)
	api.GET("/view/:id", FullHandler)
	api.GET("/download/:id", DownloadHandler)
	api.GET("/splash", SplashHandler)

	// CRUD
	// Containers
	api.GET("/containers", ContainersResourceList)
	api.GET("/containers/:container_id", ContainersResourceShow)
	api.GET("/containers/:container_id/contents", ContentsResourceList)
	api.POST("/containers", ContainersResourceCreate)
	api.PUT("/containers/:container_id", ContainersResourceUpdate)
	api.DELETE("/containers/:container_id", ContainersResourceDestroy)

	// Content API
	api.GET("/contents", ContentsResourceList)
	api.GET("/contents/:content_id", ContentsResourceShow)
	api.GET("/contents/:content_id/screens", ScreensResourceList)
	api.POST("/contents", ContentsResourceCreate)
	api.PUT("/contents/:content_id", ContentsResourceUpdate)
	api.DELETE("/contents/:content_id", ContentsResourceDestroy)
	api.DELETE("/contents/:content_id/screens", ContentScreensDestroy)

	// Screens
	api.GET("/screens", ScreensResourceList)
	api.GET("/screens/:screen_id", ScreensResourceShow)
	api.POST("/screens", ScreensResourceCreate)
	api.PUT("/screens/:screen_id", ScreensResourceUpdate)
	api.DELETE("/screens/:screen_id", ScreensResourceDestroy)

	// Tags
	api.GET("/tags", TagsResourceList)
	api.GET("/tags/:tag_id", TagsResourceShow)
	api.POST("/tags", TagsResourceCreate)
	api.PUT("/tags/:tag_id", TagsResourceUpdate)
	api.DELETE("/tags/:tag_id", TagsResourceDestroy)

	// Tasks
	api.GET("/task_requests", TaskRequestsResourceList)
	api.GET("/task_requests/:task_request_id", TaskRequestsResourceShow)
	api.POST("/task_requests", TaskRequestsResourceCreate)
	api.PUT("/task_requests/:task_request_id", TaskRequestsResourceUpdate)
	api.DELETE("/task_requests/:screen_id", TaskRequestsResourceDestroy)

	// Available tasks that can be added ot the system
	api.POST("/editing_queue/:content_id/screens/:count/:startTimeSeconds", ContentTaskScreensHandler)
	api.POST("/editing_queue/:content_id/encoding", VideoEncodingHandler)
	api.POST("/editing_queue/:content_id/webp", WebpFromScreensHandler)
	api.POST("/editing_queue/:content_id/tagging", TaggingHandler)
	api.POST("/editing_queue/:content_id/duplicates", DupesHandler)

	api.POST("/editing_container_queue/:container_id/screens/:count/:startTimeSeconds", ContainerScreensHandler)
	api.POST("/editing_container_queue/:container_id/encoding", ContainerVideoEncodingHandler)
	api.POST("/editing_container_queue/:container_id/tagging", ContainerTaggingHandler)
	api.POST("/editing_container_queue/:container_id/duplicates", DupesHandler)
	api.POST("/editing_container_queue/:container_id/remove_duplicates", ContainerRemoveDuplicatesHandler)
}
