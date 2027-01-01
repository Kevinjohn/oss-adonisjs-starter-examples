/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
| The auth strategy switch exists so the test harness can run both strategies.
| An application keeps one strategy and copies only its branch.
|
*/

import '#start/routes/notes'
import '#start/routes/reading_items'
import '#start/routes/public'
import '#start/routes/account'
import '#start/routes/reports'
import '#start/routes/teams'
import '#start/routes/admin'
import '#start/routes/masquerade'
