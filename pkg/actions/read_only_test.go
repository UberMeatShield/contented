package actions

import (
	"contented/pkg/managers"
	"fmt"
	"html/template"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestReadOnlyRoutes(t *testing.T) {
	for _, backend := range []struct {
		name string
		db   bool
	}{{"memory", false}, {"postgres", true}} {
		t.Run(backend.name, func(t *testing.T) {
			cfg, _, router := InitFakeRouterApp(backend.db)
			router.SetHTMLTemplate(template.Must(template.New("index.html").
				Funcs(template.FuncMap{"readOnly": readOnly}).
				Parse(`<meta name="contented-read-only" content="{{ readOnly }}">`)))
			container, film := CreateVideoContainer(t, router)
			manager := managers.GetManagerNoContext()
			_, before, err := manager.ListTasks(managers.TaskQuery{})
			require.NoError(t, err)

			serve := func(method string, path string) *httptest.ResponseRecorder {
				w := httptest.NewRecorder()
				router.ServeHTTP(w, httptest.NewRequest(method, path, nil))
				return w
			}
			require.Contains(t, serve(http.MethodGet, "/admin_ui/tasks").Body.String(), `content="false"`)

			cfg.ReadOnly = true
			defer func() { cfg.ReadOnly = false }()

			mutations := 0
			for _, route := range router.Routes() {
				if !strings.HasPrefix(route.Path, "/api/") || route.Method == http.MethodGet ||
					route.Method == http.MethodHead || route.Method == http.MethodOptions {
					continue
				}
				mutations++
				path := strings.NewReplacer(
					":container_id", fmt.Sprint(container.ID),
					":content_id", fmt.Sprint(film.ID),
					":screen_id", "1",
					":tag_id", "test",
					":task_request_id", "1",
					":count", "2",
					":startTimeSeconds", "1",
				).Replace(route.Path)
				w := serve(route.Method, path)
				require.Equal(t, http.StatusNotImplemented, w.Code, "%s %s", route.Method, path)
				require.JSONEq(t, `{"error":"Contented is read-only"}`, w.Body.String(), "%s %s", route.Method, path)
			}
			require.NotZero(t, mutations)

			_, after, err := manager.ListTasks(managers.TaskQuery{})
			require.NoError(t, err)
			require.Equal(t, before, after)
			require.Equal(t, http.StatusOK, serve(http.MethodGet, fmt.Sprintf("/api/contents/%d", film.ID)).Code)
			require.Equal(t, http.StatusNotFound, serve(http.MethodGet, "/admin_ui/tasks").Code)
			require.Contains(t, serve(http.MethodGet, "/ui/video").Body.String(), `content="true"`)
		})
	}
}
