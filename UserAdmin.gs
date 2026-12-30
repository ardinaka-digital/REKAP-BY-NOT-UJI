// ==========================================
// FILE: UserAdmin.gs
// KHUSUS USER MANAGEMENT & MASTER USER DATABASE
// (Terhubung ke Spreadsheet Master User Centralized)
// ==========================================

function getMasterUserSheet() {
  var ss = SpreadsheetApp.openById(ID_SPREADSHEET_USER);
  var sheet = ss.getSheetByName("Master User");
  
  if (!sheet) {
    sheet = ss.insertSheet("Master User");
    sheet.appendRow(["User ID", "Nama User", "Username", "Password", "Role Access", "Status Akun", "Keterangan"]);
    sheet.appendRow(["USR-001", "Developer Utama", "admin", "123", "DEVELOPER", "Aktif", "Akses Penuh Kelola User & System"]);
    sheet.appendRow(["USR-002", "Penyelia Kredit", "penyelia", "1", "PENYELIA", "Aktif", "Input, Rekap, & Catatan Alko"]);
    sheet.appendRow(["USR-003", "Staff Operasional", "staff", "1", "STAFF", "Aktif", "Input & Pelimpahan Dana"]);
  }
  return sheet;
}

function getDaftarUser() {
  try {
    var sheet = getMasterUserSheet();
    var lastRow = sheet.getLastRow();
    
    if (lastRow < 2) return { success: true, data: [] };

    var values = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
    var users = [];

    for (var i = 0; i < values.length; i++) {
      var row = values[i];
      if (!row[2]) continue;

      users.push({
        rowIndex: i + 2,
        userId: row[0] ? row[0].toString().trim() : "-",
        namaUser: row[1] ? row[1].toString().trim() : "-",
        username: row[2] ? row[2].toString().trim() : "-",
        password: row[3] ? row[3].toString().trim() : "",
        roleAccess: row[4] ? row[4].toString().trim().toUpperCase() : "USER",
        statusAkun: row[5] ? row[5].toString().trim() : "Aktif",
        keterangan: row[6] ? row[6].toString().trim() : "-"
      });
    }
    return { success: true, data: users };
  } catch (e) {
    return { success: false, data: [], pesan: "Gagal memuat user: " + e.toString() };
  }
}

function toggleStatusUser(rowIndex, statusBaru) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = getMasterUserSheet();
    sheet.getRange(rowIndex, 6).setValue(statusBaru);
    return { success: true, pesan: "Status user berhasil diubah menjadi " + statusBaru };
  } catch (e) {
    return { success: false, pesan: "Gagal mengubah status: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}

function simpanUserBaru(formUser) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = getMasterUserSheet();
    var nextRow = sheet.getLastRow() + 1;
    var newId = "USR-" + ("00" + nextRow).slice(-3);

    sheet.appendRow([
      newId,
      formUser.namaUser,
      formUser.username,
      formUser.password,
      formUser.roleAccess,
      "Aktif",
      formUser.keterangan || "User Baru"
    ]);

    return { success: true, pesan: "User @" + formUser.username + " berhasil ditambahkan ke Master User!" };
  } catch (e) {
    return { success: false, pesan: "Gagal menambah user: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}