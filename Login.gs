// ==========================================
// FILE: Login.gs
// KHUSUS AUTENTIKASI, LOGIN & ALIAS SERVICE
// ==========================================

/**
 * Memverifikasi credential login user dari Spreadsheet Master User
 * @param {string} username 
 * @param {string} password 
 * @return {object} Result status login, nama, role, dan pesan
 */
function apiLogin(username, password) {
  try {
    if (!username || !password) {
      return { success: false, pesan: "Username dan Password wajib diisi!" };
    }

    var sheetUser = getMasterUserSheet();
    var lastRow = sheetUser.getLastRow();

    if (lastRow < 2) {
      return { success: false, pesan: "Data Master User masih kosong!" };
    }

    var data = sheetUser.getRange(2, 1, lastRow - 1, 7).getValues();

    var cleanUser = username.toString().trim().toLowerCase();
    var cleanPass = password.toString().trim();

    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var userId     = row[0] ? row[0].toString().trim() : "";
      var namaUser   = row[1] ? row[1].toString().trim() : "User";
      var usernameVal= row[2] ? row[2].toString().trim().toLowerCase() : "";
      var passwordVal= row[3] ? row[3].toString().trim() : "";
      var role       = row[4] ? row[4].toString().trim().toUpperCase() : "USER";
      var statusAkun = row[5] ? row[5].toString().trim() : "Aktif";

      if (usernameVal === cleanUser && passwordVal === cleanPass) {
        if (statusAkun !== "Aktif") {
          return { success: false, pesan: "Akun Anda telah dinonaktifkan oleh Admin!" };
        }

        return {
          success: true,
          userId: userId,
          namaUser: namaUser,
          username: usernameVal,
          role: role,
          pesan: "Login Berhasil!"
        };
      }
    }

    return { success: false, pesan: "Username atau Password salah!" };

  } catch (err) {
    return { success: false, pesan: "Gagal memproses login: " + err.toString() };
  }
}

/**
 * Wrapper/Alias fungsi muat user untuk menjaga kompatibilitas frontend lama
 */
function muatDataUserDevServer() {
  return getDaftarUser();
}