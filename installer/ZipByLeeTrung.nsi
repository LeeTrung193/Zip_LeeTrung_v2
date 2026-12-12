; Zip by LeeTrung — bộ cài đặt Windows
; Cài vào tài khoản người dùng hiện tại (không cần quyền quản trị),
; tự động thêm menu chuột phải Explorer + đăng ký mở file nén.
Unicode True
!include "MUI2.nsh"

Name "Zip by LeeTrung"
OutFile "..\dist\ZipByLeeTrung_Setup.exe"
InstallDir "$LOCALAPPDATA\ZipByLeeTrung"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Zip by LeeTrung 2.0"
!define MUI_ICON "..\resources\icons\appIcon.ico"
!define MUI_UNICON "..\resources\icons\appIcon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\ZipByLeeTrung.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Mở Zip by LeeTrung ngay"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

Section "Cài đặt"
  SetOutPath "$INSTDIR"
  File "/oname=ZipByLeeTrung.exe" "..\dist\ZipByLeeTrung\ZipByLeeTrung-win_x64.exe"
  File "..\dist\ZipByLeeTrung\resources.neu"
  File "..\resources\icons\appIcon.ico"
  File "..\vendor\7zip\7za.exe"
  File "/oname=7-Zip-License.txt" "..\vendor\7zip\License.txt"

  ; lối tắt
  CreateShortcut "$DESKTOP\Zip by LeeTrung.lnk" "$INSTDIR\ZipByLeeTrung.exe" "" "$INSTDIR\appIcon.ico"
  CreateDirectory "$SMPROGRAMS\Zip by LeeTrung"
  CreateShortcut "$SMPROGRAMS\Zip by LeeTrung\Zip by LeeTrung.lnk" "$INSTDIR\ZipByLeeTrung.exe" "" "$INSTDIR\appIcon.ico"
  CreateShortcut "$SMPROGRAMS\Zip by LeeTrung\Gỡ cài đặt.lnk" "$INSTDIR\Uninstall.exe"

  ; --- tự động thêm menu chuột phải Explorer ---
  WriteRegStr HKCU "Software\Classes\*\shell\ZipByLeeTrungCompress" "" "Nén bằng Zip by LeeTrung"
  WriteRegStr HKCU "Software\Classes\*\shell\ZipByLeeTrungCompress" "Icon" "$INSTDIR\ZipByLeeTrung.exe"
  WriteRegStr HKCU "Software\Classes\*\shell\ZipByLeeTrungCompress\command" "" '"$INSTDIR\ZipByLeeTrung.exe" --compress "%1"'
  WriteRegStr HKCU "Software\Classes\Directory\shell\ZipByLeeTrungCompress" "" "Nén bằng Zip by LeeTrung"
  WriteRegStr HKCU "Software\Classes\Directory\shell\ZipByLeeTrungCompress" "Icon" "$INSTDIR\ZipByLeeTrung.exe"
  WriteRegStr HKCU "Software\Classes\Directory\shell\ZipByLeeTrungCompress\command" "" '"$INSTDIR\ZipByLeeTrung.exe" --compress "%1"'
  WriteRegStr HKCU "Software\Classes\*\shell\ZipByLeeTrungExtract" "" "Giải nén bằng Zip by LeeTrung"
  WriteRegStr HKCU "Software\Classes\*\shell\ZipByLeeTrungExtract" "Icon" "$INSTDIR\ZipByLeeTrung.exe"
  WriteRegStr HKCU "Software\Classes\*\shell\ZipByLeeTrungExtract\command" "" '"$INSTDIR\ZipByLeeTrung.exe" --extract "%1"'

  ; --- đăng ký mở các định dạng nén ---
  WriteRegStr HKCU "Software\Classes\ZipByLeeTrung.Archive" "" "File nén — Zip by LeeTrung"
  WriteRegStr HKCU "Software\Classes\ZipByLeeTrung.Archive\DefaultIcon" "" "$INSTDIR\ZipByLeeTrung.exe,0"
  WriteRegStr HKCU "Software\Classes\ZipByLeeTrung.Archive\shell\open\command" "" '"$INSTDIR\ZipByLeeTrung.exe" --extract "%1"'
  WriteRegNone HKCU "Software\Classes\.zip\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.7z\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.rar\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.tar\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.gz\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.tgz\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.bz2\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.xz\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.zst\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.iso\OpenWithProgids" "ZipByLeeTrung.Archive"
  WriteRegNone HKCU "Software\Classes\.cab\OpenWithProgids" "ZipByLeeTrung.Archive"

  ; --- thông tin gỡ cài đặt ---
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung" "DisplayName" "Zip by LeeTrung"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung" "DisplayVersion" "2.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung" "Publisher" "LeeTrung"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung" "DisplayIcon" "$INSTDIR\ZipByLeeTrung.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung" "InstallLocation" "$INSTDIR"
SectionEnd

Section "Uninstall"
  DeleteRegKey HKCU "Software\Classes\*\shell\ZipByLeeTrungCompress"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\ZipByLeeTrungCompress"
  DeleteRegKey HKCU "Software\Classes\*\shell\ZipByLeeTrungExtract"
  DeleteRegKey HKCU "Software\Classes\ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.zip\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.7z\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.rar\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.tar\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.gz\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.tgz\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.bz2\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.xz\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.zst\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.iso\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegValue HKCU "Software\Classes\.cab\OpenWithProgids" "ZipByLeeTrung.Archive"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZipByLeeTrung"
  Delete "$DESKTOP\Zip by LeeTrung.lnk"
  RMDir /r "$SMPROGRAMS\Zip by LeeTrung"
  Delete "$INSTDIR\ZipByLeeTrung.exe"
  Delete "$INSTDIR\resources.neu"
  Delete "$INSTDIR\appIcon.ico"
  Delete "$INSTDIR\7za.exe"
  Delete "$INSTDIR\7-Zip-License.txt"
  Delete "$INSTDIR\.zbl-lock"
  Delete "$INSTDIR\.zbl-queue.json"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
