# SWS Web - Smart Weigh Bridge System

Web version of the SWS desktop application (VB.NET, `SWS_BaF BDI ... Dev24.2`), built like CMMS:

- **SWS-API**: Node.js / Express, SQL Server (`mssql`), JWT login
- **SWS-APS**: React / Vite, same colours and components as CMMS-APS (`--ui-*` tokens, sidebar themes Light / Deep blue / Dark / TFS)

## Run locally

```bash
# Backend: http://localhost:3001
cd SWS-API
npm install
npm start

# Frontend: http://localhost:5174 (proxies /api to 3001)
cd SWS-APS
npm install
npm run dev
```

Production: `cd SWS-APS && npm run build`, then `npm start` in SWS-API serves the web and the API on port 3001.

## Configuration (`SWS-API/.env`, see `.env.example`)

| Key | Meaning |
| --- | --- |
| `DATA_MODE` | `sql` = SWS database, `demo` = sample data and simulated scales (login `admin` / `admin`) |
| `DB_SERVER`, `DB_PORT` or `DB_INSTANCE`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` | SQL Server |
| `JWT_SECRET` | Secret of the login tokens: change it |
| `SCALE_STABLE_MS` | A weight is stable after this time without change (default 1500 ms) |
| `REPORT_SHIFTS` | Shifts of "Năng suất ca và nhân viên cân" (default `06:00-14:00,14:00-22:00,22:00-06:00`) |

## Pages

| Menu | Desktop equivalent | Data |
| --- | --- | --- |
| Tổng quan trạm cân | frmSWS_Dashboard | trucks waiting, in the plant, done today, tonnes, per hour / type |
| Đăng tài | frmSWS_AddRegister, frmSWS_ListRegister | `usp_SWS_Register_Modify` (Insert) -> SWSRegister, SWSTicket, SWSTruck |
| Cân xe vào | frmSWS_WeightIn | SWSRegister / SWSTicket / SWSTicketDetail status 0 -> 10, `W1_*` |
| Cân xe ra | frmSWS_WeightOut | status 10 -> 25, `W2_*`, `QtyTare`, net = abs(W1 - W2) - tare |
| Phiếu cân & báo cáo | frmSWS_ListReportWeight | filters, totals, CSV export, printed ticket |
| Danh mục | Item, BusinessPartner | SWSTruck, BusinessPartner, Item (read only) |
| Cấu hình hệ thống | frmSWS_Configure | SWSConfigure, SWSCamera (ADMIN groups edit both, add cameras) |
| Nhân viên | FrmListEmployee, frmEmployee_AddEdit | Employee: add / edit (next code `E####`), CSV export; writes need `bbiEmployee` |
| Người dùng | frmUserRole, frmSystemUser_Add / _Edit, frmGroupUser_AddEdit | SystemUsers (MD5 upper hex), SystemGroupUser (copy rights, delete when empty), SystemPermission tree of the frmMain ribbon; needs `bbiUserList` |

Login uses `SystemUsers` (password MD5, as the desktop application).

## Báo cáo phân tích

In the menu "Báo cáo", after "Báo cáo tổng hợp": one page per report (`features/analysis`). Each report has its own right in
"Người dùng" (`bbiSWSAnalysisDocuments`, `bbiSWSAnalysisAnomalies`, ...: `perm` of `analyticsService.REPORTS`), checked by the API
too. A group without a SystemPermission row for one of them has the right of "Báo cáo" (`bbiSWSReport`) until an administrator
sets it (the tree shows "Chưa phân quyền riêng"). The API computes them
(`services/analyticsService.js`, `GET /api/reports/7..15?from&to&truckNo&businessNo&group&threshold`) from one row per
register (`listTicketFacts`) and sends the columns with the rows, so the page has no column list of its own.

| Menu | What it shows |
| --- | --- |
| Chênh lệch chứng từ | net weight - quantity of the SO / PO lines of the truck (KG lines, `ExpectedQty`); more than 20% apart = "Chứng từ không khớp chuyến", left out of the totals |
| Phiếu bất thường | cancelled after weigh-in, tare typed (`QtyTare` ≠ SUM(`QTare`)), plates of the weigh-out ≠ weigh-in, registered plate not on the truck; light: plate typed / misread. Plates compared as sets (tractor + trailer), 2 characters of tolerance, failed reads ignored |
| Xe chờ quá lâu | registers of the last 60 days still at status 0 / 10 for more than N hours |
| Thời gian quay vòng | register → weigh-in → weigh-out, by hour, hour × weekday (heat map), weekday, item, partner, type |
| Năng suất ca & NV cân | weighings, tonnes, handling time, typed plates, typed tare per operator / shift (`REPORT_SHIFTS`) |
| Sản lượng so sánh kỳ | tonnes in / out of the range against the same length just before |
| Bì khai báo & thực tế | empty weight (deliveries: weigh-in, receipts: weigh-out, median) against `SWSTruck.Capacity` and `EstWeight` |
| Đối chiếu Cân 1 & 2 | empty weight of the same truck at the weigh-in and at the weigh-out; assumes scale 1 for the weigh-in and scale 2 for the weigh-out (the ticket does not store the scale) |
| Xe & tài xế vi phạm | overloads (> `OverallLength` + 500 kg), days with more than 2 registrations, serious anomalies, per truck or driver |

## Ngôn ngữ (VN / EN)

As the buttons `bbiLanguageVN` / `bbiLanguageEN` of the desktop: "Ngôn ngữ" in the user menu (languages the group sees in
SystemPermission; ADMIN groups both) and VN / EN on the sign-in page. A user with `SystemUsers.AllowChangeLanguage = 0` works
in Vietnamese; `DefaultLanguage` is the language of the first sign-in in a browser. Both are set in "Người dùng".

The pages are written in Vietnamese. In English, `SWS-APS/src/i18n` replaces every text shown (React renders, toasts, answers of
the API, printed reports, CSV exports) from the dictionary `i18n/en.js`: `EXACT` (whole texts) and `RULES` (texts with numbers or
codes), as `Untils.ChangeLanguage` translates the captions of a form. Data (names, items, plates) is not in it and stays as it is.
A new text of the interface needs its English in `en.js`, else it shows in Vietnamese.

## Đăng tài (register)

Rebuilt from `View/SWS/Entity/Register` of the desktop application:

- **List** (`frmSWS_ListRegister`): dates, register search, "Số lần đăng tài" of the plate that day
  (`fn_SWS_CountRegisterInDay`, highlighted above `SWS_TIME_REGISTRY`), "Mời cân xe" (spoken by the browser,
  vi-VN voice when installed), "Hủy phiếu" (groups GROUPADMIN / GROUPSCALE, status 30 "Hủy bỏ phiếu").
- **Tạo phiếu đăng tài** (`frmSWS_AddRegister`): same fields, required fields, order of the checks and limits
  (empty truck ≤ 40,000 kg, maximum load ≤ 100,000 kg). Field meaning: `OriginNumber` = GPLX, `ExternalNumber` = CCCD,
  `EstWeight` = empty truck, `WeightNet` = maximum load, `CitizenId` = RFID card, `EmployeeNo` = person creating it.
  Enter in driver / phone / GPLX / CCCD = `usp_SWS_Suggest_Driver`, in the plate = `usp_SWS_Suggest_Truck`
  (fills the weights). The card reader types the code + Enter: the field is then locked (× to read again).
- **Limit of the day**: refused when the registrations of the plate today are above `SWS_TIME_REGISTRY`
  (same test as the desktop, `count > limit`).
- **WMS plan** (`frmSWS_SelectSO_PO` / `InsertItem`): the plan of the plate is shown in the form; saving is refused
  when the truck has no approved SO (types 200 / 201) or PO (others); its lines are written to `SWSTicketDetail`
  (`usp_SWS_InsertTicketDetail`) before `usp_SWS_Register_Modify`. Needs `WMS_DB_*` in `.env`; without it the register
  is saved without lines and the user is warned.
- **Cập nhật phiếu** (`frmSWS_UpdateRegiste`): every field is shown; only the driver and the plate can be changed, by
  GROUPADMIN / GROUPSCALE; the note becomes "Người dùng … đã cập nhật lại thông tin tài xế và biển số xe".

## Scales

The API reads the indicators itself: `SWS_SCALE_TCPIP_1` / `_2` of `SWSConfigure` (`{"address","port"}`, `Status = 1`),
frames split on STX, weight = characters 3..8 of a 10-character frame (as `frmMain.si_DataReceived`).
The browser receives the weights by Server-Sent Events (`/api/scale/stream`).

"Tiến hành cân" asks the API to freeze the current **stable** weight (`POST /api/weighing/capture`); the ticket is then
saved with that capture id, so the weight saved is always the one read from the indicator, never a number sent by
the browser. A capture is used once and expires after 15 minutes.

## Cameras and ticket pictures

Cameras come from `SWSCamera` (`Status = 1`): `ViewType` = the scale whose weighing pages show the camera (1 = "Cân 1",
2 = "Cân 2"); the role comes from `CAMType` / `CAMLocation` (`OV` or type 3 = overview, `Behind` = behind, else front).
ADMIN groups add and edit them in "Cấu hình hệ thống" → "Camera" (location, scale, type, address, port, user,
password, status). The password is never sent to the pages: left empty, the saved one is kept. After a save the API
reads the cameras again and opens their streams with the new address. Browsers cannot play RTSP,
so the API reads `rtsp://user:pass@ip:port/aicamerademo` with **ffmpeg** (package `ffmpeg-static`, or `FFMPEG_PATH`).
One decoding per camera gives two series of JPEG pictures, `CAMERA_LIVE_FPS` (10) a second: the live view
(`CAMERA_LIVE_WIDTH` = 800 px, about 4 Mbit/s per camera shown) and 1280 px pictures, used for the tickets, the plate
recognition and the enlarged view of a camera (about 13 Mbit/s while it is open). A page receives the live pictures of
all its cameras in one response (`GET /api/camera-feeds/stream?ids=1,2,3&hd=1`, `hd` = cameras enlarged, one
connection of the browser) and draws them on a canvas; a browser that
reads too slowly skips pictures instead of falling behind, and a hidden tab closes the stream. A camera is read only
while someone looks at it (stopped 30 s after the last page). The cameras measured on site send HEVC 2560×1440 at
20 fps; decoding and one bilinear scaling to 1280 px take about half a CPU core per camera shown.

"Tiến hành cân" takes the pictures of the 3 cameras together with the weight. On save they are written to
`SWS_TICKET_PATH` with the names of the desktop application (`<RegisterId>_W1_F.jpg`, `_W1_B.jpg`, `_W1_OV.jpg`,
`_W2_...`) and recorded in `SWSTicket.W1_FrontPicture` ... `W2_OverviewFront`, so the desktop reports show them and the web
shows the pictures taken by the desktop. The account running the API needs read / write access to that share.
A camera that does not answer does not block the weighing: the ticket is saved without its picture and a warning is shown.

Not in the web version yet: QC samples, user / permission management.

## Plate recognition (Camera.RecognizeLicensePlateNumber)

- AI.ANPR V5 SDK of AItech (`AIAnpr-Document.pdf`), COM `AItech.ClsAiAnprX64V5`, installed and activated on the API server
  (`C:\Program Files (x86)\AITECH\ANPRx64V5\Bin\aiAnprActivate.exe`). The API keeps it loaded in a PowerShell process
  (`tools/anpr-host.ps1`): `setDifficultyLevel(ANPR_LEVEL)` once, then `getNumberPlate` (or `getNumberPlateWithArea` with
  `ANPR_AREA`) on the pictures of the front / behind plate cameras taken by "Tiến hành cân xe".
- Level 2 (the level of the document for weighbridges) reads two-line plates (`60R / 065.21` -> `60R06521`) that the default
  level of the desktop misses; about 0.6 s a picture. Best pictures: 1280x720, characters 25-50 px high (the live view is
  scaled to 1280 wide).
- No plate read: the next live pictures are tried (`ANPR_TRIES`, 3 by default; the desktop tries 5) and the picture kept is
  the one the plate was read on.
- The plates read fill "Bảng số trước / sau"; the operator can correct them. `W1/W2_HandInputLPN` = F / B / FB for a plate
  typed (different from the one read), `Auto` otherwise. Plate pictures: `<RegisterId>_W1_LPN_F.jpg`, `_LPN_B`, `_W2_LPN_F`...
  in `W1/W2_FrontPicture_LPN` / `BehindPicture_LPN`, shown under the plate fields; "Cân xe ra" shows those of the weigh-in.
- Demo mode: the plate drawn by the simulated camera. `ANPR=off` turns it off. `GET /api/anpr`: state of the SDK.

## API

Every response is `{ success: true, data }` or `{ success: false, error }`. Bearer token from `POST /api/auth/login`.

`GET /api/health` · `GET /api/lookups` · `GET /api/dashboard` · `GET|POST /api/registers` · `PUT /api/registers/:id` ·
`POST /api/registers/:id/cancel` · `GET /api/weighing/queue?mode=in|out` · `POST /api/weighing/capture` ·
`POST /api/weighing/:id/in|out` · `GET /api/weighing/capture/:id/images/:cameraId` · `GET /api/camera-feeds?view=in|out` ·
`GET /api/camera-feeds/stream?ids=&hd=` · `GET /api/camera-feeds/:id/frame` · `GET /api/registers/:id/pictures[/:field]` · `GET /api/scale` · `GET /api/scale/stream` · `GET /api/master/trucks|partners|items` ·
`GET /api/configure` · `PUT /api/configure/:key` · `GET|POST /api/cameras` · `PUT /api/cameras/:id` · `GET /api/users`

## Scale data (frmMain "SCALE, LIGHT & LED TCPIP")

- **Indicators**: TCP to `SWS_SCALE_TCPIP_1` / `_2` (`{"address","port"}`, `Status = 1`). Frame: STX + 10 characters,
  weight = characters 4..9 (e.g. `<STX>+00037300<ETX>` = 37,300 kg). Data without STX is read as text (last number).
  The weight shown is the last one received (0 until the first): it changes only when the indicator sends a new value,
  as `txtScaleWeight` of the desktop; silence is not an error (TCP keep-alive detects a dead connection).
  Stable = above `SCALE_MIN_WEIGHT` (30 kg) and unchanged for `SCALE_STABLE_MS` (4 s).
  `SWSConfigure` is read again every 30 s: a changed address is used without restarting the API.
- **LED boards**: `SWS_LED` (scale 1) / `SWS_LED_2` (scale 2), command `*[P10]<kg>[!]` when the weight changes
  (at most ~2 a second) and again every 60 s. `SCALE_LED=0` in `.env` stops it (when the desktop still drives the boards).
- **Page "Dữ liệu cầu cân"**: state of each indicator, LED board and lights, counters and the last 30 data received
  (`GET /api/scale/diagnostics`, `POST /api/scale/reconnect`).
- **COM indicators** (`SWS_SCALE_COM_1/2`) are not read: the desktop does not read them either (only TCP in frmMain).
- **Simulator**: `npm run scale-sim` in SWS-API (ports 20000 / 30000, or `node tools/scale-simulator.js 21000 31000`)
  sends real indicator frames 4 times a second; type `1 37300`, `2 0`, `auto`, `q`. Close Hercules first (same ports).

## Cân xe ra (frmSWS_WeightOut)

- Scale 2 by default (as the desktop); cameras of the chosen scale; red light when a register is chosen, green after saving.
- Register by RFID card / register id / plate (status 10) or the waiting list; loads the first weighing (weight, time,
  plates, pictures shown next to the pictures of the weigh-out) and the goods.
- Net weight as the desktop: `|weight in - weight out - tare|`. Default tare: SUM(QTare) of the open WMS receive order
  lines of the register (`usp_WMS_GetListItemInSWS @Type = 0`, `Code2 = RegisterId`), else `fn_SWS_GetQtyTareByRegisterId`.
- "Thông tin kho nhập" under the cameras (grid of `GetlistItemByWMS`): open WMS order lines of the register (item,
  unit, quantity requested, quantity entered by the warehouse, bags, PO/SO), else the lines of the register;
  "Đọc lại" reads WMS again while the truck is on the scale (the tare follows unless the operator changed it).
- Checks of `CheckDataIsValid` (net weight > 0, both plates), confirmation "Kết thúc cân và cho xe ra?", "In phiếu".
- Saves `W2_*` (operator = employee number, end = time of "Tiến hành cân xe", plates, pictures), `QtyTare`,
  `SWSTicketDetail.QNet`, status 25. `SWSRegister.WeightNet` (maximum load) is left as it is.
- `SWSTicketDetail` is replaced by the open WMS order lines of the register (`InsertItem`: `usp_WMS_GetListItemInSWS`
  @Type 0 receive / 1 delivery, `Code2 = RegisterId`) in the same transaction, before the ticket goes to status 25.
- After the save, the net weight goes back to WMS as `btnSaveEnd_Click`:
  1. `WMS_UpdateItem`: `BranchNo = '26,520'` (text, as the desktop) on `WMSDeliveryFinishedGoodsOrderHeader` (sales
     200/201) or `WMSReceiveOrderHeader` (others), `WHERE Code2 = RegisterId`;
  2. `usp_WMS_CheckListItemInWMS`: with exactly one line, unless UOM = `CAI`, when `Netweight = 0` or the order code ends
     with `B01`, `ReceiveQty = net` and `EditDate` on the line (`WMS_UpdateListDeatilInWMS`).
  All in one WMS transaction (the desktop commits each statement). The SWS ticket is never rolled back: a WMS error is
  shown as a warning after the save and written in the log of the API (`[wms] ...`).
- `WMS_WRITEBACK` in `.env`: `on` (default), `dryrun` (statements run then rolled back; the answer of
  `POST /api/weighing/:id/out` shows in `wms.preview` what would be written), `off`.
- Trigger `InsertTriggerPCS` on `SWSTicket` (status 25) writes into `BaFBD7061_PCS` and `BaFBD7061_WMS`: on a server
  without those databases (e.g. a local copy) every weigh-out fails, from the desktop as from the web.

WMS: `WMS_DB_*` in `.env` (database `WMS` on the same server).

## IP addresses

The pages and the API never show the addresses of the scales, LED boards, lights and cameras: errors say what is wrong
("không có thiết bị nghe ở cổng đã cấu hình", "hết thời gian chờ kết nối", ...) and the "Dữ liệu cầu cân" page names the
configuration key (`SWS_SCALE_TCPIP_1`, `SWS_LED`, ...). Addresses are only in the log of the API and, for the group
GROUPADMIN, in "Cấu hình hệ thống" and the camera list (`***` for the other groups).
