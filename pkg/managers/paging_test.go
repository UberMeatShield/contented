package managers

import (
	"math"
	"net/url"
	"strconv"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPaginationBounds(t *testing.T) {
	query := url.Values{"page": {"3"}, "per_page": {"9000"}}
	offset, limit, page := GetPagination(&query, 24)
	require.Equal(t, 48, offset)
	require.Equal(t, 24, limit)
	require.Equal(t, 3, page)

	query.Set("page", strconv.Itoa(math.MaxInt))
	offset, _, _ = GetPagination(&query, 24)
	require.Equal(t, math.MaxInt, offset)

	start, end := GetOffsetEnd(2, 4, 6)
	require.Equal(t, 4, start)
	require.Equal(t, 6, end)
	for _, outOfRange := range []int{3, math.MaxInt} {
		start, end = GetOffsetEnd(outOfRange, 4, 6)
		require.Equal(t, 6, start)
		require.Equal(t, 6, end)
	}
}
