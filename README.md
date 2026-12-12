# Zip by LeeTrung

Phần mềm nén và giải nén file cho Windows, giao diện tiếng Việt, mã nguồn mở.

## Tính năng

- Tạo: ZIP (mật khẩu AES-256, chia nhỏ), 7Z (mã hóa, ẩn tên file),
  TAR / TAR.GZ / TAR.BZ2 / TAR.XZ, gói tự giải nén.
- Giải nén: ZIP, 7Z, RAR/RAR5, TAR, GZ, BZ2, XZ, ZST, ISO, CAB và các
  bộ chia nhỏ. (RAR là định dạng độc quyền của RARLAB nên phần mềm
  chỉ giải nén RAR, không tạo file RAR.)
- Động cơ nén gốc 7-Zip đa luồng cho file lớn; hủy tác vụ, kiểm tra
  dung lượng trống, ghi file an toàn.
- Menu chuột phải Explorer tự động khi cài đặt; mở file nén bằng bấm đúp.
- Quét an toàn/virus (macro Office, file giả dạng, EICAR…), khu cách ly,
  tra VirusTotal bằng mã băm, quét Windows Defender/ClamAV.
- Sửa chữa file nén hỏng, file khôi phục .rev, cập nhật/đồng bộ file nén,
  tìm file trùng nội dung, chuyển đổi định dạng, chia/ghép file, SHA-256.
- Giao diện tùy biến: nhiều chủ đề màu, độ trong suốt, tùy biến thanh
  công cụ, hồ sơ nén, mục ưa thích, lịch sử.

## Tải về

Tải bộ cài mới nhất tại mục **Releases** của kho này:
`ZipByLeeTrung_Setup.exe` (cài vào tài khoản người dùng, không cần
quyền quản trị, tự thêm menu chuột phải).

Phần mềm kiểm tra cập nhật qua file `version.json` đính kèm bản
phát hành mới nhất.

## Tự build

Yêu cầu: Node.js, Neutralinojs CLI, NSIS (Windows).

```bash
npm install -g @neutralinojs/neu
neu update          # tải binary Neutralino cho Windows vào bin/
neu build --release # tạo dist/ZipByLeeTrung/
# đặt vendor/7zip/7za.exe (từ gói 7-Zip extra chính thức) cạnh mã nguồn
makensis installer/ZipByLeeTrung.nsi
```

Chạy kiểm thử: `node tests/run-tests.js`

Bản demo một file HTML: `python3 build-demo.py`

## Thành phần bên thứ ba

- [Neutralinojs](https://neutralino.js.org) — khung ứng dụng desktop (MIT)
- [zip.js](https://github.com/gildas-lormeau/zip.js) — ZIP/AES-256 (BSD-3)
- [7-Zip](https://www.7-zip.org) — động cơ nén (LGPL, xem
  `vendor/7zip/License.txt`)

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io),
certificate by [SignPath Foundation](https://signpath.org).

- Authors: LeeTrung (chủ kho mã nguồn)
- Reviewers: LeeTrung
- Approvers: LeeTrung (phê duyệt từng yêu cầu ký)

## Giấy phép

MIT — xem file [LICENSE](LICENSE).
