# 🎉 Happy New Year 2027

Cây thông Năm Mới 2027 3D lấp lánh, điều khiển bằng **cử chỉ tay** qua webcam. Có nhạc nền, ảnh kỷ niệm treo quanh cây, pháo hoa và lời chúc chạy chữ ở cuối.

Mặt trăng dùng bản đồ màu NASA LROC 2025 và dữ liệu độ cao LOLA từ [NASA CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/) (visualization by Ernie Wright).

Chạy local để đổi **ảnh, nhạc, tên người nhận, lời chúc, chữ ký và màu lá** ngay trên trang. Bản GitHub Pages là chỉ xem; ảnh có thể lưu ngoài repository bằng Supabase Storage.

> Webcam chỉ dùng để nhận diện tay **ngay trên máy bạn**; hình từ camera không được gửi đi đâu. Ảnh bạn chủ động chọn để upload sẽ được gửi tới Supabase khi đã bật lưu trữ cloud.

---

## 1️⃣ Cài Node.js (chỉ làm một lần)

Vào https://nodejs.org, tải bản **LTS** (nút bên trái), rồi cài như phần mềm bình thường: cứ bấm *Next* đến hết.

Đã cài rồi thì bỏ qua bước này.

## 2️⃣ Tải dự án về máy

Chọn **một** trong hai cách.

### Cách A: tải file ZIP (dễ nhất)

1. Mở https://github.com/IamLongLou/Happynewyear2027
2. Bấm nút xanh **`<> Code`** → **Download ZIP**.
3. Giải nén file vừa tải: chuột phải → *Extract All…* (Windows) hoặc nhấp đúp (Mac).

### Cách B: dùng git

Nếu máy có [git](https://git-scm.com/downloads), mở Terminal / PowerShell và chạy:

```powershell
git clone https://github.com/IamLongLou/Happynewyear2027.git
```

Lệnh này tạo thư mục `Happynewyear2027` chứa toàn bộ dự án.

## 3️⃣ Mở cây thông

Vào thư mục dự án rồi **nhấp đúp**:

- **Windows:** `start.bat`
- **Mac:** `start.command`. Lần đầu nếu Mac báo không mở được: chuột phải vào file → **Open** → **Open**.

Một cửa sổ đen nhỏ hiện lên, rồi trình duyệt tự mở trang cây thông (`http://localhost:3000`). Nếu trình duyệt không tự mở, hãy tự gõ địa chỉ in trong cửa sổ đen.

- Khi trình duyệt hỏi quyền **camera**, bấm **Cho phép**.
- Muốn tắt: đóng tab trình duyệt và đóng cửa sổ đen.

> ⚠️ Đừng đóng cửa sổ đen khi đang dùng trang, vì nó giữ trang chạy và lưu các thay đổi của bạn.

---

## ✋ Cách chơi

Nhạc được thử tự phát khi mở trang; nếu trình duyệt chặn, bấm/click vào trang hoặc nút **♫** một lần để bật.

| Cử chỉ | Điều xảy ra |
|---|---|
| Di chuyển tay | Xoay cây |
| ✋ Xòe cả bàn tay | Hạt sáng và ảnh **bung ra** khắp nơi |
| Thả lỏng tay hoặc rút tay ra | Mọi thứ thu về thành **cây thông** |
| 🤏 Chụm ngón cái và ngón trỏ | **Phóng to một tấm ảnh**; thả ra để quay lại |
| ✌️ Giơ chữ V (khi cây đang đứng yên) | **Chế độ lễ hội**: nền xanh dương, pháo hoa, cáp treo |
| ✊ Nắm tay (trong chế độ lễ hội) | **Đoạn kết**: tuyết băng và lời chúc hiện dần |
| ☝️ Giơ một ngón trỏ (trong đoạn kết) | Hạt sáng ghép thành một hình đặc biệt 🎁 |

Ở góc trên bên phải: nút **♫** bật/tắt nhạc, nút **⚙** mở Settings.

Mẹo: ngồi chỗ đủ sáng, để cả bàn tay lọt vào khung hình; một tay là đủ.

---

## ⚙️ Đổi ảnh, nhạc, lời chúc

Bấm nút **⚙** ở góc trên bên phải:

| Mục | Cách dùng |
|---|---|
| **Tên người nhận** | Hiện thành một dòng riêng ngay dưới tiêu đề **HAPPY NEW YEAR 2027** |
| **Lời chúc** | Câu chữ chạy ở đoạn kết |
| **Chữ ký** | Hiện dưới lời chúc |
| **Màu lá** | Chọn màu là thấy cây đổi màu ngay; *Màu mặc định* để về màu xanh |
| **Ảnh** | **+ Thêm ảnh** (chọn nhiều ảnh cùng lúc, có cả ảnh `.gif` động). Bấm **×** trên ảnh để xoá |
| **Nhạc nền** | Chọn bài trong danh sách, hoặc **+ Thêm bài** để dùng nhạc của bạn |

Bấm **Lưu** là xong. Bấm **Đóng** để bỏ qua những gì chưa lưu.

### Mọi thứ được lưu ở đâu?

Ngay trong thư mục dự án trên máy bạn:

| Thứ | Nằm ở |
|---|---|
| Ảnh (chế độ local) | `assets/photos/` |
| Ảnh (chế độ online) | Supabase Storage; chỉ URL công khai nằm trong `config.json` trên Git |
| Nhạc | `assets/music/` |
| Tên, lời chúc, chữ ký, màu lá, bài nhạc đang chọn | `config.json` |

Vì vậy:

- Muốn gửi cây thông cho người khác ở chế độ local, chỉ cần **nén cả thư mục** gửi đi. Người nhận nhấp đúp `start.bat` là thấy đúng như bạn đã làm.
- Bạn cũng có thể **chép ảnh hoặc nhạc thẳng vào** `assets/photos/` hay `assets/music/`. Lần sau mở trang (hoặc mở Settings), chúng tự xuất hiện.
- Ở chế độ local, xoá ảnh bằng nút **×** sẽ xoá luôn file trong `assets/photos/`. Ảnh remote chỉ bị gỡ khỏi danh sách trong `config.json`; xóa file trong Supabase riêng nếu không muốn giữ bản sao.

### Mẹo về file

- Ảnh: `.jpg`, `.png`, `.webp`, `.gif`. Ảnh nhẹ (dưới ~1 MB) giúp trang chạy mượt, nhất là khi có nhiều ảnh.
- Nhạc: `.mp3`, `.m4a`, `.ogg`, `.wav`. Mỗi file tối đa 60 MB.
- Chọn *— Không có nhạc —* nếu không muốn có nhạc nền.

---

## ❓ Gặp lỗi?

| Vấn đề | Cách xử lý |
|---|---|
| Cửa sổ đen báo *Chua cai Node.js* | Cài Node.js ở bước 1, rồi nhấp đúp `start.bat` lại |
| Cửa sổ đen hiện rồi tắt ngay | Nhớ **giải nén** ZIP trước khi chạy, đừng chạy thẳng trong file nén |
| Không thấy camera / tay không nhận | Kiểm tra đã bấm *Cho phép* camera; đóng các ứng dụng khác đang dùng webcam (Zoom, Meet…) |
| Không có tiếng | Bấm vào trang một lần hoặc bấm nút ♫ (trình duyệt chặn tự phát nhạc khi chưa tương tác) |
| Không thấy nút ⚙ | Bạn đang mở trang theo cách khác. Hãy mở bằng `start.bat` / `start.command` |
| Bấm Lưu báo lỗi | Cửa sổ đen đã bị đóng. Mở lại `start.bat` rồi thử lại |
| Máy chạy giật | Bớt số ảnh, dùng ảnh nhẹ hơn; trên điện thoại / máy yếu trang tự giảm số hạt |

---

## 🌐 GitHub Pages miễn phí và ảnh trên Supabase

Sau khi bật GitHub Pages với nguồn **GitHub Actions** và workflow triển khai chạy thành công, trang sẽ ở:

https://iamlonglou.github.io/Happynewyear2027/

Bản online là **chỉ xem**: GitHub Pages phục vụ mã, nhạc và `config.json`; ảnh được tải từ URL public của Supabase Storage. Nút Settings bị ẩn, nên không ai có thể upload từ trang public. Sau khi đổi nội dung hoặc ảnh trên máy local, đẩy `config.json` lên nhánh `main` để GitHub Pages cập nhật.

Supabase Free hiện là `$0/tháng`, gồm `1 GB` file storage, `5 GB` egress và tối đa `50 MB` mỗi file; project có thể tạm pause nếu hoạt động thấp trong 7 ngày. Để không phát sinh phí, giữ project ở Free và không bật nâng cấp/add-on trả phí. Hạn mức có thể thay đổi; xem [bảng giá](https://supabase.com/pricing), [giới hạn upload](https://supabase.com/docs/guides/storage/uploads/file-limits) và [quy tắc pause](https://supabase.com/docs/guides/platform/free-project-pausing). Ảnh trong bucket public ai cũng có thể xem, nhưng quyền upload chỉ được giữ ở server local.

### Bật upload ảnh Supabase (chỉ làm một lần)

1. Tạo project Supabase Free và tạo **public bucket** tên `xmas-photos` trong Storage.
2. Sao chép `.env.example` thành `.env`; điền Project URL và `service_role` secret key từ cài đặt API của project. Không commit `.env`, không dán secret key vào HTML hoặc GitHub Pages.
3. Chạy `node server.js` trên máy của bạn rồi mở Settings. Khi `.env` hợp lệ, ảnh mới sẽ được upload trực tiếp lên Supabase; khi chưa cấu hình, server vẫn dùng thư mục local như cũ.
4. Bấm **Lưu**, kiểm tra các URL trong `config.json`, rồi commit/push `config.json` như các thay đổi khác. Bản public chỉ nhận URL ảnh và không có khóa ghi.

### Chuyển bộ ảnh đang có ra khỏi Git

Sau khi đã tạo bucket public và cấu hình `.env`, trong thư mục dự án chạy:

```powershell
npm run migrate:photos -- --delete-local
```

Lệnh upload toàn bộ ảnh trong `assets/photos/`, ghi URL vào `config.json` nguyên tử, rồi mới xóa file local. Nếu upload hay ghi cấu hình thất bại, ảnh local được giữ nguyên và các object vừa upload sẽ được dọn. Sau khi thành công, xem lại `config.json`, rồi commit cả thay đổi config và các file ảnh bị xóa; `.gitignore` sẽ ngăn ảnh local mới bị thêm nhầm.

---

## 🛠️ Dành cho người biết code

- `index.html`: toàn bộ giao diện, hiệu ứng 3D (Three.js) và nhận diện tay (MediaPipe). Thư viện tải từ CDN nên cần có mạng.
- `server.js`: server Node không cần thư viện ngoài, chỉ nghe ở `127.0.0.1`. Nó phục vụ Settings và upload ảnh local; nếu `.env` có Supabase credentials, upload ảnh đi thẳng lên Storage. Chạy bằng `npm start` hoặc `node server.js`.
- `supabase-storage.js`: REST client phía Node; service-role key không được gửi xuống trình duyệt.
- `migrate-photos.js`: di chuyển ảnh local sang Supabase, chỉ xóa local khi dùng cờ `--delete-local` và mọi upload/config đã thành công.
- Mở bằng một static server khác thì trang vẫn đọc `config.json` để hiển thị, chỉ ẩn nút ⚙.
- Mô hình 3D (`assets/longcat2.glb`) và hình đoạn kết (`assets/nick.png`) là cố định, khai báo ở `DEFAULT_RESOURCES` / `NICK_JUDY_IMAGE` trong `index.html`. Màu và số hạt khác chỉnh trong `CONFIG`.

```
├── start.bat / start.command   # nhấp đúp để chạy
├── server.js                   # server local
├── config.json                 # chữ, màu, nhạc đang chọn, thứ tự ảnh
├── index.html
└── assets/
    ├── photos/                 # ảnh của bạn
    ├── music/                  # nhạc
    ├── longcat2.glb, longcat1.glb
    └── nick.png
```
