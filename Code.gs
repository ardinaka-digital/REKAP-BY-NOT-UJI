// ==========================================
// FILE: Code.gs
// KONFIGURASI DATABASE SPREADSHEET & CORE API (UPGRADED)
// 1. Safe Numeric Parsing (Fix Bug x100 dari desimal .00 / ,00)
// 2. Proteksi Total Biaya & Uraian (Anti-Rusak Balance saat Monitor/Transaksi)
// 3. Validasi Anti-Overpay & Reversal Audit Log Aman
// 4. Server-Side PDF Slip Lampiran & Cetak Ulang Riwayat (SlipPelimpahanPDF)
// ==========================================

// 1. Spreadsheet Transaksi & Rekap Akad Notaris (Database Transaksi Utama)
const ID_SPREADSHEET = "1e56uAKiYKYElogntjKyeMYjJqsk8IdG86yfLS3qAy2M";

// 2. Spreadsheet Centralized Master User (Khusus User & Akses Login)
const ID_SPREADSHEET_USER = "1W1-NRQdacfBkkXUjxsO3BK286MDz7HNJD0JDgOegRDs";

// 3. Daftar Tab Notaris Resmi
const NOTARIS_LIST = ["DEVI ANANJI", "DWIE PONNY S", "JULI CRISTIE"];

// 3b. Email Default Notaris (Kosong untuk notaris yang belum didaftarkan)
const DEFAULT_NOTARIS_EMAILS = {
  "DEVI ANANJI": "ananjidevi1@gmail.com",
  "DWIE PONNY S": "ppatdwieponnys@gmail.com",
  "JULI CRISTIE": ""
};

// 3c. Rekening Tujuan Default Pelimpahan Notaris
const DEFAULT_NOTARIS_REKENING = {
  "DEVI ANANJI": { noRek: "1993000279", atasNama: "DEVI ANANJI" },
  "DWIE PONNY S": { noRek: "1991191913", atasNama: "DWIE PONNY S" },
  "JULI CRISTIE": { noRek: "", atasNama: "JULI CRISTIE" }
};

function getDefaultRekeningNotarisServer(namaNotaris) {
  var key = (namaNotaris || "").toString().trim().toUpperCase();
  if (DEFAULT_NOTARIS_REKENING[key]) return DEFAULT_NOTARIS_REKENING[key];
  if (key.indexOf("DEVI ANANJI") !== -1) return DEFAULT_NOTARIS_REKENING["DEVI ANANJI"];
  if (key.indexOf("DWIE PONNY") !== -1) return DEFAULT_NOTARIS_REKENING["DWIE PONNY S"];
  if (key.indexOf("JULI CRISTIE") !== -1) return DEFAULT_NOTARIS_REKENING["JULI CRISTIE"];
  return { noRek: "", atasNama: namaNotaris || "" };
}

function formatRekeningTujuanServer(noRek, atasNama, namaNotaris) {
  var rekClean = (noRek || "").toString().trim();
  var anClean = (atasNama || "").toString().trim();
  if (!rekClean && namaNotaris) {
    var def = getDefaultRekeningNotarisServer(namaNotaris);
    rekClean = def.noRek || "";
    if (!anClean) anClean = def.atasNama || "";
  }
  if (!rekClean) return "-";
  return anClean ? (rekClean + " (" + anClean + ")") : rekClean;
}

function getDefaultEmailNotarisServer(namaNotaris) {
  var key = (namaNotaris || "").toString().trim().toUpperCase();
  if (DEFAULT_NOTARIS_EMAILS[key]) return DEFAULT_NOTARIS_EMAILS[key];
  if (key.indexOf("DEVI ANANJI") !== -1) return DEFAULT_NOTARIS_EMAILS["DEVI ANANJI"];
  if (key.indexOf("DWIE PONNY") !== -1) return DEFAULT_NOTARIS_EMAILS["DWIE PONNY S"];
  return "";
}

function parseDaftarEmailServer(rawStr) {
  if (!rawStr) return [];
  var arr = rawStr.toString().split(/[,;\n]+/);
  var hasil = [];
  var seen = {};
  var re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (var i = 0; i < arr.length; i++) {
    var em = arr[i].trim();
    if (!em) continue;
    var low = em.toLowerCase();
    if (re.test(em) && !seen[low]) {
      seen[low] = true;
      hasil.push(em);
    }
  }
  return hasil;
}

function susunOpsiPenerimaEmail(emailUtamaRaw, emailTambahanRaw, namaNotaris) {
  var utamaList = parseDaftarEmailServer(emailUtamaRaw);
  if (utamaList.length === 0 && namaNotaris) {
    var defEm = getDefaultEmailNotarisServer(namaNotaris);
    if (defEm) utamaList.push(defEm);
  }
  var ccRawList = parseDaftarEmailServer(emailTambahanRaw);
  var seenTo = {};
  for (var i = 0; i < utamaList.length; i++) {
    seenTo[utamaList[i].toLowerCase()] = true;
  }
  var ccFinal = [];
  for (var j = 0; j < ccRawList.length; j++) {
    if (!seenTo[ccRawList[j].toLowerCase()]) {
      ccFinal.push(ccRawList[j]);
    }
  }
  return {
    to: utamaList.join(","),
    cc: ccFinal.join(","),
    allLabel: utamaList.concat(ccFinal).join(", ")
  };
}

// 4. PIN Default Konfirmasi Pelimpahan (Bisa di-override dari PropertiesService)
function getAppPin() {
  var props = PropertiesService.getScriptProperties();
  return props.getProperty("APP_PELIMPAHAN_PIN") || "1234";
}

// ==========================================
// ROUTER & ENTRY POINT WEB APP
// ==========================================
function doGet() {
  return HtmlService.createTemplateFromFile('Index')
      .evaluate()
      .setTitle('Sistem Rekapitulasi & Monitor Penampungan Notaris')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ==========================================
// HELPER PARSING ANGKA AMAN (FIX BUG x100!)
// Menangani: number, "Rp 550,164,710.00", "Rp 550.164.710,00", "1.500.000", "1500000"
// ==========================================
function parseNominalAman(val) {
  if (val === null || typeof val === 'undefined' || val === '') return 0;
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.round(val);
  }

  var str = val.toString().trim();
  if (!str || str === '-') return 0;

  var isNeg = str.indexOf('-') === 0 || (str.indexOf('(') !== -1 && str.indexOf(')') !== -1);
  // Buang simbol mata uang dan spasi, sisakan digit, titik, dan koma
  var clean = str.replace(/[^0-9.,]/g, '');
  if (!clean) return 0;

  var lastDot = clean.lastIndexOf('.');
  var lastComma = clean.lastIndexOf(',');

  if (lastDot !== -1 && lastComma !== -1) {
    // Ada titik DAN koma: pemisah desimal adalah yang paling kanan
    if (lastDot > lastComma) {
      // Format US: 550,164,710.00
      clean = clean.replace(/,/g, '');
    } else {
      // Format ID: 550.164.710,00
      clean = clean.replace(/\./g, '').replace(',', '.');
    }
  } else if (lastComma !== -1) {
    var afterComma = clean.substring(lastComma + 1);
    if (afterComma.length <= 2 && clean.indexOf(',') === lastComma) {
      // Format desimal koma: 1500000,00
      clean = clean.replace(',', '.');
    } else {
      // Format ribuan koma: 1,500,000
      clean = clean.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    var afterDot = clean.substring(lastDot + 1);
    if (afterDot.length <= 2 && clean.indexOf('.') === lastDot) {
      // Format desimal titik: 1500000.00
      // biarkan titik sebagai desimal
    } else {
      // Format ribuan titik: 1.500.000
      clean = clean.replace(/\./g, '');
    }
  }

  var num = parseFloat(clean);
  if (isNaN(num)) return 0;
  return isNeg ? -Math.round(num) : Math.round(num);
}

function formatRpServer(num) {
  var val = parseNominalAman(num);
  return "Rp " + val.toLocaleString("id-ID");
}

function terbilangAngkaServer(nominal) {
  var bilangan = Math.floor(Math.abs(parseNominalAman(nominal)));
  var angka = ["", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"];
  var hasil = "";

  if (bilangan < 12) {
    hasil = " " + angka[bilangan];
  } else if (bilangan < 20) {
    hasil = terbilangAngkaServer(bilangan - 10) + " Belas";
  } else if (bilangan < 100) {
    hasil = terbilangAngkaServer(Math.floor(bilangan / 10)) + " Puluh " + terbilangAngkaServer(bilangan % 10);
  } else if (bilangan < 200) {
    hasil = " Seratus " + terbilangAngkaServer(bilangan - 100);
  } else if (bilangan < 1000) {
    hasil = terbilangAngkaServer(Math.floor(bilangan / 100)) + " Ratus " + terbilangAngkaServer(bilangan % 100);
  } else if (bilangan < 2000) {
    hasil = " Seribu " + terbilangAngkaServer(bilangan - 1000);
  } else if (bilangan < 1000000) {
    hasil = terbilangAngkaServer(Math.floor(bilangan / 1000)) + " Ribu " + terbilangAngkaServer(bilangan % 1000);
  } else if (bilangan < 1000000000) {
    hasil = terbilangAngkaServer(Math.floor(bilangan / 1000000)) + " Juta " + terbilangAngkaServer(bilangan % 1000000);
  } else if (bilangan < 1000000000000) {
    hasil = terbilangAngkaServer(Math.floor(bilangan / 1000000000)) + " Miliar " + terbilangAngkaServer(bilangan % 1000000000);
  } else {
    hasil = terbilangAngkaServer(Math.floor(bilangan / 1000000000000)) + " Triliun " + terbilangAngkaServer(bilangan % 1000000000000);
  }
  return hasil.trim();
}

function terbilangRupiahServer(nominal) {
  var val = parseNominalAman(nominal);
  if (val === 0) return "Nol Rupiah";
  var prefix = val < 0 ? "Minus " : "";
  return (prefix + terbilangAngkaServer(val) + " Rupiah").replace(/\s+/g, " ");
}

function parseRowIdSafe(id) {
  if (!id || typeof id !== 'string') return null;
  var lastIdx = id.lastIndexOf('_');
  if (lastIdx === -1) return null;
  var sheetName = id.substring(0, lastIdx);
  var rowIndex = parseInt(id.substring(lastIdx + 1), 10);
  if (!sheetName || isNaN(rowIndex) || rowIndex < 4) return null;
  return { sheetName: sheetName, rowIndex: rowIndex };
}

// ==========================================
// UTILITIES & DANA ESTIM
// ==========================================
function getDanaEstimProps() {
  try {
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheetRekap = ss.getSheetByName("REKAP TOTAL");
    if (sheetRekap) {
      var valRaw = sheetRekap.getRange("B5").getValue();
      var nominal = parseNominalAman(valRaw);
      var ts = sheetRekap.getRange("E5").getValue() ? sheetRekap.getRange("E5").getValue().toString() : "-";

      if (nominal === 0) {
        var props = PropertiesService.getScriptProperties();
        var propVal = parseNominalAman(props.getProperty("DANA_ESTIM_VAL"));
        if (propVal > 0) nominal = propVal;
      }

      return { nominal: nominal, timestamp: ts };
    }
  } catch (e) {
    Logger.log("Error getDanaEstimProps: " + e.toString());
  }

  var propsFallback = PropertiesService.getScriptProperties();
  return {
    nominal: parseNominalAman(propsFallback.getProperty("DANA_ESTIM_VAL")),
    timestamp: propsFallback.getProperty("DANA_ESTIM_TS") || "-"
  };
}

function simpanDanaEstim(nominalInput, timestampCustom) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ts = timestampCustom || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + " WIB";
    var nominalVal = parseNominalAman(nominalInput);

    var props = PropertiesService.getScriptProperties();
    props.setProperty("DANA_ESTIM_VAL", nominalVal.toString());
    props.setProperty("DANA_ESTIM_TS", ts);

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheetRekap = ss.getSheetByName("REKAP TOTAL");

    if (sheetRekap) {
      var cellEstim = sheetRekap.getRange("B5");
      cellEstim.setValue(nominalVal);
      cellEstim.setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');

      sheetRekap.getRange("E5").setValue(ts);

      var lastRow = sheetRekap.getLastRow();
      var startRow = 10;
      var targetRow = startRow;

      if (lastRow >= startRow) {
        var vals = sheetRekap.getRange(startRow, 1, lastRow - startRow + 1, 2).getValues();
        for (var i = 0; i < vals.length; i++) {
          if (!vals[i][0] && !vals[i][1]) {
            targetRow = startRow + i;
            break;
          }
          if (i === vals.length - 1) {
            targetRow = startRow + vals.length;
          }
        }
      }

      sheetRekap.getRange(targetRow, 1).setValue(ts);
      sheetRekap.getRange(targetRow, 2).setValue(nominalVal);
      sheetRekap.getRange(targetRow, 2).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    }

    return { success: true, pesan: "Data Saldo ESTEM terupdate (" + formatRpServer(nominalVal) + ") dan tersinkron." };
  } catch (err) {
    return { success: false, pesan: "Gagal simpan dana estimasi: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function getNextAvailableRow(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 4) return 5;
  var values = sheet.getRange(1, 2, Math.max(lastRow, 50), 1).getValues();
  var lastFilledRow = 0;
  for (var i = values.length - 1; i >= 0; i--) {
    var val = values[i][0] ? values[i][0].toString().trim() : "";
    if (val !== "" && val.toLowerCase() !== "nama debitur" && val.toLowerCase().indexOf("rekap tagihan") === -1) {
      lastFilledRow = i + 1;
      break;
    }
  }
  return Math.max(lastFilledRow + 1, 5);
}

function countExistingDebitur(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 4) return 0;
  var values = sheet.getRange(1, 2, Math.max(lastRow, 50), 1).getValues();
  var count = 0;
  for (var i = 3; i < values.length; i++) {
    var val = values[i][0] ? values[i][0].toString().trim() : "";
    if (val !== "" && val.toLowerCase() !== "nama debitur" && val.toLowerCase().indexOf("rekap tagihan") === -1) {
      count++;
    }
  }
  return count;
}

function formatDateToIso(val) {
  if (!val) return "-";
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  var str = val.toString().trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  var parts = str.split("/");
  if (parts.length === 3) {
    var day = ("0" + parts[0]).slice(-2);
    var month = ("0" + parts[1]).slice(-2);
    var year = parts[2].split(" ")[0];
    if (year.length === 4) return year + "-" + month + "-" + day;
  }
  return str;
}

// ==========================================
// DATA FETCHING & TRANSAKSI NOTARIS
// ==========================================
function getSemuaData() {
  try {
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var allData = [];

    var danaEstimInfo = getDanaEstimProps();

    var rekapSummary = {
      "GRAND_TOTAL": 0,
      "TOTAL_PENDING": 0,
      "TOTAL_DITANSAKSIKAN": 0,
      "TOTAL_AKAD": 0,
      "PER_NOTARIS": { "DEVI ANANJI": 0, "DWIE PONNY S": 0, "JULI CRISTIE": 0 },
      "PER_NOTARIS_PENDING": { "DEVI ANANJI": 0, "DWIE PONNY S": 0, "JULI CRISTIE": 0 },
      "DANA_ESTIM": danaEstimInfo.nominal,
      "TIMESTAMP_ESTIM": danaEstimInfo.timestamp,
      "SELISIH": 0
    };

    NOTARIS_LIST.forEach(function(sheetName) {
      var sheet = ss.getSheetByName(sheetName);
      if (!sheet) return;

      var lastRow = sheet.getLastRow();
      if (lastRow < 4) return;

      var range = sheet.getRange(4, 1, Math.max(lastRow - 3, 1), 13);
      var values = range.getValues();

      for (var i = 0; i < values.length; i++) {
        var row = values[i];
        var namaDebitur = row[1] ? row[1].toString().trim() : "";
        if (!namaDebitur || namaDebitur.toLowerCase() === "nama debitur" || namaDebitur.toLowerCase().indexOf("rekap tagihan") !== -1) continue;

        var rowIndex = 4 + i;
        var tglAkadFormatted = formatDateToIso(row[2]);
        var uraianBiaya = row[3] ? row[3].toString().trim() : "-";
        var subNominal = row[4] ? row[4].toString().trim() : "-";
        var nominal = parseNominalAman(row[5]);
        var catatanAlko = row[6] ? row[6].toString().trim() : "-";
        var tglPelimpahanFormatted = formatDateToIso(row[7]);
        var statusRaw = row[8] ? row[8].toString().trim() : "Dalam Penampungan";
        var statusPenampungan = (statusRaw === "Sudah Ditransaksikan") ? "Sudah Ditransaksikan" : "Dalam Penampungan";
        var statusBerkas = (statusRaw === "Selesai") ? "Selesai" : "In Progress";
        var diinputOleh = row[9] ? row[9].toString().trim() : "-";
        var skimKredit = row[10] ? row[10].toString().trim() : "-";
        var plafon = parseNominalAman(row[11]);

        var rawColM = row[12];
        var nominalDitransaksikan = parseNominalAman(rawColM);
        // Hanya fallback jika kolom M benar-benar kosong & status Sudah Ditransaksikan
        if ((rawColM === "" || rawColM === null || typeof rawColM === "undefined") && statusPenampungan === "Sudah Ditransaksikan") {
          nominalDitransaksikan = nominal;
        }
        if (nominal > 0 && nominalDitransaksikan > nominal) {
          nominalDitransaksikan = nominal;
        }
        var sisaNominal = Math.max(nominal - nominalDitransaksikan, 0);

        allData.push({
          id: sheetName + "_" + rowIndex,
          sheetName: sheetName,
          rowIndex: rowIndex,
          no: row[0] || (i + 1),
          namaDebitur: namaDebitur,
          tglAkad: tglAkadFormatted,
          uraianBiaya: uraianBiaya,
          subNominal: subNominal,
          nominal: nominal,
          nominalDitransaksikan: nominalDitransaksikan,
          sisaNominal: sisaNominal,
          statusPenampungan: statusPenampungan,
          tglPelimpahan: tglPelimpahanFormatted,
          statusBerkas: statusBerkas,
          catatanAlko: catatanAlko,
          diinputOleh: diinputOleh,
          skimKredit: skimKredit,
          plafon: plafon,
          targetSelesai: tglAkadFormatted
        });

        rekapSummary.TOTAL_AKAD++;
        rekapSummary.GRAND_TOTAL += nominal;
        rekapSummary.PER_NOTARIS[sheetName] = (rekapSummary.PER_NOTARIS[sheetName] || 0) + nominal;
        rekapSummary.PER_NOTARIS_PENDING[sheetName] = (rekapSummary.PER_NOTARIS_PENDING[sheetName] || 0) + sisaNominal;
        rekapSummary.TOTAL_DITANSAKSIKAN += nominalDitransaksikan;
      }
    });

    rekapSummary.TOTAL_PENDING = Math.max(rekapSummary.GRAND_TOTAL - rekapSummary.TOTAL_DITANSAKSIKAN, 0);
    rekapSummary.SELISIH = rekapSummary.TOTAL_PENDING - rekapSummary.DANA_ESTIM;

    return { success: true, data: allData, summary: rekapSummary };
  } catch (err) {
    return { success: false, pesan: "Error Server: " + err.toString() };
  }
}

function simpanTransaksiBaru(form, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(form.notaris);
    if (!sheet) return { success: false, pesan: "Sheet Notaris " + form.notaris + " tidak ditemukan!" };

    var nominalNum = parseNominalAman(form.nominal);
    var plafonNum = parseNominalAman(form.plafon);
    var nextRow = getNextAvailableRow(sheet);
    var noUrut = countExistingDebitur(sheet) + 1;
    var nomFmt = formatRpServer(nominalNum);
    var timeStampLog = "[" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + "] Input Baru oleh " + (userEmail || "User") +
                       " | Debitur: " + form.namaDebitur +
                       " | Total: " + nomFmt +
                       " | Rincian: " + (form.uraianBiaya || "-");

    var tglAkadVal = form.tglAkad ? new Date(form.tglAkad) : new Date();

    sheet.getRange(nextRow, 1, 1, 13).setValues([[
      noUrut,
      form.namaDebitur,
      tglAkadVal,
      form.uraianBiaya,
      "",
      nominalNum,
      form.catatanAlko || "-",
      "",
      "Dalam Penampungan",
      timeStampLog,
      form.skimKredit || "-",
      plafonNum,
      0
    ]]);

    sheet.getRange(nextRow, 3).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(nextRow, 6).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheet.getRange(nextRow, 12).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheet.getRange(nextRow, 13).setNumberFormat('#,##0');

    SpreadsheetApp.flush();

    var statusEmailInfo = "";
    if (form.kirimEmail) {
      try {
        var penerimaInfo = susunOpsiPenerimaEmail(form.emailNotaris, form.emailTambahan || form.cc || "", form.notaris);
        if (penerimaInfo.to) {
          kirimEmailRekapNotaris(form, userEmail);
          statusEmailInfo = " & Email rekap berhasil terkirim ke " + penerimaInfo.allLabel;
        } else {
          statusEmailInfo = " (Catatan: Transaksi tersimpan, alamat email tujuan kosong)";
        }
      } catch (errEmail) {
        statusEmailInfo = " (Catatan: Transaksi tersimpan, namun email gagal terkirim: " + errEmail.toString() + ")";
      }
    }

    return { success: true, pesan: "Transaksi " + form.namaDebitur + " berhasil disimpan!" + statusEmailInfo };
  } catch (err) {
    return { success: false, pesan: "Gagal simpan: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function simpanBatchTransaksiServer(batchList, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    if (!batchList || batchList.length === 0) {
      return { success: false, pesan: "Data batch kosong!" };
    }

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var suksesCount = 0;
    var errorList = [];

    for (var i = 0; i < batchList.length; i++) {
      var item = batchList[i];
      if (!item.notaris || !item.namaDebitur) continue;

      var sheet = ss.getSheetByName(item.notaris);
      if (!sheet) {
        errorList.push("Baris " + (i + 1) + ": Sheet Notaris " + item.notaris + " tidak ditemukan");
        continue;
      }

      var nominalNum = parseNominalAman(item.nominal);
      var plafonNum = parseNominalAman(item.plafon);
      var nextRow = getNextAvailableRow(sheet);
      var noUrut = countExistingDebitur(sheet) + 1;
      var nomFmt = formatRpServer(nominalNum);
      var timeStampLog = "[" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + "] Excel Import oleh " + (userEmail || "User") +
                         " | Debitur: " + item.namaDebitur +
                         " | Total: " + nomFmt +
                         " | Rincian: " + (item.uraianBiaya || "-");
      var tglAkadVal = item.tglAkad ? new Date(item.tglAkad) : new Date();

      sheet.getRange(nextRow, 1, 1, 13).setValues([[
        noUrut,
        item.namaDebitur,
        tglAkadVal,
        item.uraianBiaya || "-",
        "",
        nominalNum,
        item.catatanAlko || "-",
        "",
        "Dalam Penampungan",
        timeStampLog,
        item.skimKredit || "-",
        plafonNum,
        0
      ]]);

      sheet.getRange(nextRow, 3).setNumberFormat('yyyy-mm-dd');
      sheet.getRange(nextRow, 6).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
      sheet.getRange(nextRow, 12).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
      sheet.getRange(nextRow, 13).setNumberFormat('#,##0');

      suksesCount++;
    }

    SpreadsheetApp.flush();

    var infoPesan = "Berhasil mengimpor " + suksesCount + " dari " + batchList.length + " data transaksi dari Excel!";
    if (errorList.length > 0) {
      infoPesan += " (Catatan kendala: " + errorList.join("; ") + ")";
    }

    return { success: true, pesan: infoPesan };
  } catch (err) {
    return { success: false, pesan: "Error server batch: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function simpanEditFull(payload, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var parsed = parseRowIdSafe(payload.id);
    if (!parsed) return { success: false, pesan: "ID transaksi tidak valid!" };

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(parsed.sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    var rowIndex = parsed.rowIndex;
    var nominalBaru = parseNominalAman(payload.nominal);
    var plafonBaru = parseNominalAman(payload.plafon);
    var sudahTrx = parseNominalAman(sheet.getRange(rowIndex, 13).getValue());

    if (nominalBaru < sudahTrx) {
      return {
        success: false,
        pesan: "Total Biaya baru (" + formatRpServer(nominalBaru) + ") tidak boleh lebih kecil dari saldo yang sudah ditransaksikan (" + formatRpServer(sudahTrx) + "). Batalkan/rollback pelimpahan terlebih dahulu jika ingin menurunkan total biaya."
      };
    }

    var nomFmt = formatRpServer(nominalBaru);
    var timeStampLog = "[" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + "] Edit Full oleh " + (userEmail || "User") +
                       " | Debitur: " + payload.namaDebitur +
                       " | Total Baru: " + nomFmt +
                       " | Rincian: " + (payload.uraianBiaya || "-");
    var logLama = sheet.getRange(rowIndex, 10).getValue().toString();
    var logBaru = (logLama ? logLama + "\n" : "") + timeStampLog;

    var tglAkadVal = payload.tglAkad ? new Date(payload.tglAkad) : sheet.getRange(rowIndex, 3).getValue();

    // Hitung status penampungan konsisten berdasarkan balance jika user tidak memaksa salah status
    var statusFinal = payload.statusPenampungan || ((sudahTrx >= nominalBaru && nominalBaru > 0) ? "Sudah Ditransaksikan" : "Dalam Penampungan");

    sheet.getRange(rowIndex, 2).setValue(payload.namaDebitur);
    sheet.getRange(rowIndex, 3).setValue(tglAkadVal).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(rowIndex, 4).setValue(payload.uraianBiaya || "-");
    sheet.getRange(rowIndex, 6).setValue(nominalBaru).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheet.getRange(rowIndex, 7).setValue(payload.catatanAlko || "-");
    sheet.getRange(rowIndex, 9).setValue(statusFinal);
    sheet.getRange(rowIndex, 10).setValue(logBaru);
    sheet.getRange(rowIndex, 11).setValue(payload.skimKredit || "-");
    sheet.getRange(rowIndex, 12).setValue(plafonBaru).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');

    SpreadsheetApp.flush();

    var statusEmailInfo = "";
    if (payload.kirimEmail) {
      try {
        payload.notaris = parsed.sheetName;
        payload.nominal = nominalBaru;
        payload.plafon = plafonBaru;
        var penerimaUpd = susunOpsiPenerimaEmail(payload.emailNotaris, payload.emailTambahan || payload.cc || "", parsed.sheetName);
        if (penerimaUpd.to) {
          kirimEmailRekapNotaris(payload, userEmail);
          statusEmailInfo = " & Email update terkirim ke " + penerimaUpd.allLabel;
        } else {
          statusEmailInfo = " (Catatan: Update tersimpan, alamat email tujuan kosong)";
        }
      } catch (e) {
        statusEmailInfo = " (Email gagal terkirim: " + e.toString() + ")";
      }
    }

    return { success: true, pesan: "Data " + payload.namaDebitur + " berhasil diperbarui!" + statusEmailInfo };
  } catch (err) {
    return { success: false, pesan: "Gagal edit: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function findNextEmptyRowByDebitur(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 4) return 4;
  var colB = sheet.getRange(1, 2, lastRow, 1).getValues();
  var lastFilled = 3;
  for (var i = colB.length - 1; i >= 3; i--) {
    var val = colB[i][0];
    if (val !== "" && val !== null && val.toString().trim() !== "") {
      lastFilled = i + 1;
      break;
    }
  }
  return lastFilled + 1;
}

function migrasiPindahNotaris(payload, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    if (!payload || !payload.id) {
      return { success: false, pesan: "Data transaksi tidak lengkap!" };
    }
    if (!payload.pin || payload.pin !== getAppPin()) {
      return { success: false, pesan: "PIN Konfirmasi salah! Migrasi dibatalkan." };
    }

    var parsed = parseRowIdSafe(payload.id);
    if (!parsed) return { success: false, pesan: "ID transaksi tidak valid!" };

    var notarisAsal = parsed.sheetName;
    var notarisTujuan = (payload.notarisTujuan || "").toString().trim();
    if (!notarisTujuan || NOTARIS_LIST.indexOf(notarisTujuan) === -1) {
      return { success: false, pesan: "Notaris tujuan tidak valid!" };
    }
    if (notarisTujuan === notarisAsal) {
      return { success: false, pesan: "Notaris tujuan sama dengan notaris asal (" + notarisAsal + ")." };
    }

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheetAsal = ss.getSheetByName(notarisAsal);
    var sheetTujuan = ss.getSheetByName(notarisTujuan);
    if (!sheetAsal) return { success: false, pesan: "Sheet asal '" + notarisAsal + "' tidak ditemukan!" };
    if (!sheetTujuan) return { success: false, pesan: "Sheet tujuan '" + notarisTujuan + "' tidak ditemukan!" };

    var rowAsal = parsed.rowIndex;
    var dataAsal = sheetAsal.getRange(rowAsal, 1, 1, 13).getValues()[0];
    var statusAsal = (dataAsal[8] || "").toString().trim();
    if (statusAsal === "Pindah Notaris") {
      return { success: false, pesan: "Transaksi ini sudah pernah dimigrasi / dipindahkan sebelumnya!" };
    }

    var namaDebitur = dataAsal[1] ? dataAsal[1].toString().trim() : "-";
    var uraianLama = dataAsal[3] ? dataAsal[3].toString().trim() : "-";
    var nominalAwal = parseNominalAman(dataAsal[5]);
    var logLama = dataAsal[9] ? dataAsal[9].toString() : "";
    var plafonAwal = parseNominalAman(dataAsal[11]);
    var sudahTrxAwal = parseNominalAman(dataAsal[12]);

    if (nominalAwal <= 0 && sudahTrxAwal <= 0) {
      return { success: false, pesan: "Nominal transaksi ini sudah Rp 0 (tidak ada saldo untuk dimigrasi)." };
    }

    var tglNowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
    var alasan = (payload.alasan || "Pindah notaris").toString().trim();
    var actor = userEmail || "User";

    // 1. Tulis ke SHEET TUJUAN (baris baru tanpa duplikasi)
    var newRow = findNextEmptyRowByDebitur(sheetTujuan);
    var nextNoUrut = newRow - 3;
    var logMasuk = "[" + tglNowStr + "] MIGRASI MASUK dari " + notarisAsal + " (Baris #" + rowAsal + ") oleh " + actor + " | Alasan: " + alasan;
    var logTujuan = logLama ? (logLama + "\n" + logMasuk) : logMasuk;

    var rowBaru = [
      nextNoUrut,
      dataAsal[1],                 // B: Nama Debitur
      dataAsal[2],                 // C: Tgl Akad
      uraianLama,                  // D: Uraian
      dataAsal[4],                 // E: Sub Nominal
      nominalAwal,                 // F: Total Biaya
      dataAsal[6],                 // G: Catatan Alko
      dataAsal[7],                 // H: Tgl Pelimpahan
      dataAsal[8] || "Dalam Penampungan", // I: Status Penampungan
      logTujuan,                   // J: Audit Log
      dataAsal[10],                // K: Skim Kredit
      plafonAwal,                  // L: Plafon
      sudahTrxAwal                 // M: Total Ditransaksikan
    ];

    sheetTujuan.getRange(newRow, 1, 1, 13).setValues([rowBaru]);
    sheetTujuan.getRange(newRow, 6).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheetTujuan.getRange(newRow, 12).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheetTujuan.getRange(newRow, 13).setNumberFormat('#,##0');

    // 2. CORET & NOL-KAN DI SHEET ASAL (arsip tetap ada, saldo 0 agar tidak dobel hitung!)
    var prefixPindah = "[PINDAH KE " + notarisTujuan + "] ";
    var uraianCoret = (uraianLama.indexOf(prefixPindah) === 0) ? uraianLama : (prefixPindah + uraianLama);
    var logKeluar = "[" + tglNowStr + "] MIGRASI KELUAR -> Pindah ke " + notarisTujuan + " (Baris #" + newRow + ") oleh " + actor +
                    " | Alasan: " + alasan +
                    " | Nominal awal: " + formatRpServer(nominalAwal) +
                    ", Terbayar awal: " + formatRpServer(sudahTrxAwal) +
                    " (dinolkan agar tidak duplikasi)";
    var logAsalBaru = logLama ? (logLama + "\n" + logKeluar) : logKeluar;

    sheetAsal.getRange(rowAsal, 4).setValue(uraianCoret);
    sheetAsal.getRange(rowAsal, 6).setValue(0).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheetAsal.getRange(rowAsal, 9).setValue("Pindah Notaris");
    sheetAsal.getRange(rowAsal, 10).setValue(logAsalBaru);
    sheetAsal.getRange(rowAsal, 13).setValue(0).setNumberFormat('#,##0');

    SpreadsheetApp.flush();

    return {
      success: true,
      pesan: "Berhasil migrasi " + namaDebitur + " dari " + notarisAsal + " ke " + notarisTujuan + " (baris #" + newRow + "). Baris asal sudah dicoret & dinolkan (Rp 0) agar tidak duplikasi!"
    };
  } catch (err) {
    return { success: false, pesan: "Gagal migrasi: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function hapusTransaksi(id) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var parsed = parseRowIdSafe(id);
    if (!parsed) return { success: false, pesan: "ID transaksi tidak valid!" };

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(parsed.sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    sheet.deleteRow(parsed.rowIndex);
    return { success: true, pesan: "Transaksi berhasil dihapus permanen!" };
  } catch (err) {
    return { success: false, pesan: "Gagal hapus: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// EMAIL SERVICES & PELIMPAHAN DANA
// ==========================================
function kirimEmailRekapNotaris(form, userEmail) {
  var subject = "📋 REKAP AKAD NOTARIS BARU - " + (form.namaDebitur || "").toUpperCase();
  var nominalFmt = formatRpServer(form.nominal);
  var plafonFmt = formatRpServer(form.plafon);

  var htmlBody =
    '<div style="font-family: Segoe UI, Helvetica, Arial, sans-serif; background-color: #f1f5f9; padding: 25px 15px;">' +
      '<div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;">' +
        '<div style="background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); padding: 25px; text-align: center; color: #ffffff;">' +
          '<h2 style="margin: 0; font-size: 20px; font-weight: 700;">REKAP &amp; MONITOR PENAMPUNGAN NOTARIS</h2>' +
          '<p style="margin: 5px 0 0 0; font-size: 13px; color: #bfdbfe;">Pemberitahuan Pendaftaran Akad Baru</p>' +
        '</div>' +
        '<div style="padding: 25px;">' +
          '<p style="font-size: 14px; color: #334155; margin-top: 0;">Yth. Notaris <strong>' + (form.notaris || '-') + '</strong>,</p>' +
          '<p style="font-size: 13px; color: #64748b; line-height: 1.5;">Berikut adalah rincian pendaftaran biaya akad kredit baru yang telah dicatatkan:</p>' +
          '<table style="width: 100%; border-collapse: collapse; margin: 20px 0; background-color: #f8fafc; border: 1px solid #e2e8f0;">' +
            '<tr style="background-color: #e2e8f0;"><th colspan="2" style="padding: 10px 15px; text-align: left; font-size: 13px; color: #1e293b;">RINCIAN TRANSAKSI DEBITUR</th></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; width: 40%; border-bottom: 1px solid #e2e8f0;">Nama Debitur</td><td style="padding: 10px 15px; font-size: 13px; color: #0f172a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + (form.namaDebitur || '-') + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Skim Kredit</td><td style="padding: 10px 15px; font-size: 13px; color: #2563eb; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + (form.skimKredit || '-') + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Plafon Kredit</td><td style="padding: 10px 15px; font-size: 13px; color: #059669; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + plafonFmt + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Tanggal Akad</td><td style="padding: 10px 15px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">' + (form.tglAkad || '-') + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Total Biaya Akad</td><td style="padding: 10px 15px; font-size: 14px; color: #1e3a8a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + nominalFmt + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b;">Uraian Biaya</td><td style="padding: 10px 15px; font-size: 13px; color: #334155;">' + (form.uraianBiaya || '-') + '</td></tr>' +
          '</table>' +
          '<p style="font-size: 12px; color: #94a3b8; margin-bottom: 0; text-align: center;">Dicatat oleh: ' + (userEmail || 'System User') + '</p>' +
        '</div>' +
        '<div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px; text-align: center; font-size: 11px; color: #64748b;">' +
          '<strong style="color: #1e293b;">DEVELOPED BY ARDINAKA DIGITAL</strong><br>ardinakadigital@gmail.com | 08112928286' +
        '</div>' +
      '</div>' +
    '</div>';

  var penerima = susunOpsiPenerimaEmail(form.emailNotaris, form.emailTambahan || form.cc || "", form.notaris);
  if (!penerima.to) throw new Error("Alamat email tujuan tidak valid atau kosong.");
  var mailOpts = {
    to: penerima.to,
    subject: subject,
    htmlBody: htmlBody
  };
  if (penerima.cc) mailOpts.cc = penerima.cc;
  MailApp.sendEmail(mailOpts);
}

function kirimEmailTransaksikanNotaris(item, payload, userEmail) {
  var subject = "💸 INFORMASI PELIMPAHAN DANA AKAD NOTARIS - " + (item.namaDebitur || "").toUpperCase();
  var nominalTrxNum = parseNominalAman(payload.nominalTransaksikan);
  var nominalTotalNum = parseNominalAman(item.nominalTotal);
  var sisaStlh = (typeof payload.sisaCustom !== 'undefined')
    ? parseNominalAman(payload.sisaCustom)
    : Math.max(nominalTotalNum - nominalTrxNum, 0);

  var nominalTrxFmt = formatRpServer(nominalTrxNum);
  var nominalTotalFmt = formatRpServer(nominalTotalNum);
  var sisaStlhFmt = formatRpServer(sisaStlh);
  var tglPelimpahanFmt = payload.tglPelimpahanCustom || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");

  var rekTujuanEmail = formatRekeningTujuanServer(payload.rekeningTujuan, payload.namaPemilikRekening, item.sheetName);
  var rekRow = (rekTujuanEmail && rekTujuanEmail !== "-")
    ? '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Rekening Tujuan</td><td style="padding: 10px 15px; font-size: 13px; color: #1e3a8a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + rekTujuanEmail + '</td></tr>'
    : '';
  var uraianRow = payload.uraianBiayaBaru
    ? '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b;">Catatan / Uraian Biaya</td><td style="padding: 10px 15px; font-size: 13px; color: #334155;">' + payload.uraianBiayaBaru + '</td></tr>'
    : '';

  var htmlBody =
    '<div style="font-family: Segoe UI, Helvetica, Arial, sans-serif; background-color: #f1f5f9; padding: 25px 15px;">' +
      '<div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;">' +
        '<div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 25px; text-align: center; color: #ffffff;">' +
          '<h2 style="margin: 0; font-size: 20px; font-weight: 700;">REKAP &amp; MONITOR PENAMPUNGAN NOTARIS</h2>' +
          '<p style="margin: 5px 0 0 0; font-size: 13px; color: #d1fae5;">Pemberitahuan Pelimpahan Dana Transaksi</p>' +
        '</div>' +
        '<div style="padding: 25px;">' +
          '<p style="font-size: 14px; color: #334155; margin-top: 0;">Yth. Notaris <strong>' + (item.sheetName || '-') + '</strong>,</p>' +
          '<p style="font-size: 13px; color: #64748b; line-height: 1.5;">Pemberitahuan pelimpahan dana penampungan untuk debitur berikut telah berhasil diproses:</p>' +
          '<table style="width: 100%; border-collapse: collapse; margin: 20px 0; background-color: #f8fafc; border: 1px solid #e2e8f0;">' +
            '<tr style="background-color: #e2e8f0;"><th colspan="2" style="padding: 10px 15px; text-align: left; font-size: 13px; color: #1e293b;">RINCIAN PELIMPAHAN DANA</th></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; width: 40%; border-bottom: 1px solid #e2e8f0;">Nama Debitur</td><td style="padding: 10px 15px; font-size: 13px; color: #0f172a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + (item.namaDebitur || '-') + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Tanggal Pelimpahan</td><td style="padding: 10px 15px; font-size: 13px; color: #0d6efd; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + tglPelimpahanFmt + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Nominal Pelimpahan</td><td style="padding: 10px 15px; font-size: 14px; color: #059669; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + nominalTrxFmt + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Total Nominal Biaya</td><td style="padding: 10px 15px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">' + nominalTotalFmt + '</td></tr>' +
            '<tr><td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Sisa Belum Ditransaksikan</td><td style="padding: 10px 15px; font-size: 13px; color: #dc2626; font-weight: 700; border-bottom: 1px solid #e2e8f0;">' + sisaStlhFmt + '</td></tr>' +
            rekRow +
            uraianRow +
          '</table>' +
          '<p style="font-size: 12px; color: #94a3b8; margin-bottom: 0; text-align: center;">Diproses oleh: ' + (userEmail || 'System User') + '</p>' +
        '</div>' +
        '<div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px; text-align: center; font-size: 11px; color: #64748b;">' +
          '<strong style="color: #1e293b;">DEVELOPED BY ARDINAKA DIGITAL</strong><br>ardinakadigital@gmail.com | 08112928286' +
        '</div>' +
      '</div>' +
    '</div>';

  var penerimaTrx = susunOpsiPenerimaEmail(payload.emailNotaris, payload.emailTambahan || payload.cc || "", item.sheetName);
  if (!penerimaTrx.to) throw new Error("Alamat email tujuan tidak valid atau kosong.");
  var mailOptsTrx = {
    to: penerimaTrx.to,
    subject: subject,
    htmlBody: htmlBody
  };
  if (penerimaTrx.cc) mailOptsTrx.cc = penerimaTrx.cc;
  MailApp.sendEmail(mailOptsTrx);
}

// ==========================================
// PROSES PELIMPAHAN DANA (AMAN & ANTI-MERUSAK BALANCE)
// ==========================================
function prosesTransaksikanDana(payload, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (!payload || payload.pin !== getAppPin()) {
      return { success: false, pesan: "PIN Konfirmasi Salah! Transaksi Dibatalkan." };
    }

    var parsed = parseRowIdSafe(payload.id);
    if (!parsed) return { success: false, pesan: "ID transaksi tidak valid!" };

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(parsed.sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    var rowIndex = parsed.rowIndex;
    var rowData = sheet.getRange(rowIndex, 1, 1, 13).getValues()[0];

    var namaDebitur = rowData[1] ? rowData[1].toString().trim() : "-";
    var tglAkadIso = formatDateToIso(rowData[2]);
    var uraianLama = rowData[3] ? rowData[3].toString().trim() : "-";
    var nominalTotalLama = parseNominalAman(rowData[5]);
    var logLama = rowData[9] ? rowData[9].toString() : "";
    var skimKredit = rowData[10] ? rowData[10].toString().trim() : "-";
    var plafon = parseNominalAman(rowData[11]);
    var nominalSblm = parseNominalAman(rowData[12]);

    var nominalInputBaru = parseNominalAman(payload.nominalTransaksikan);
    if (nominalInputBaru <= 0) {
      return { success: false, pesan: "Nominal pelimpahan harus lebih dari Rp 0!" };
    }

    // PROTEKSI KETAT:
    // - Kolom F (Total Biaya Awal) 100% TERKUNCI di menu Transaksi (edit Kolom F hanya lewat menu Edit).
    // - Kolom D (Uraian Biaya) boleh diperbarui / dicoret ([BATAL] ...) dari menu Transaksi tanpa mengubah Kolom F.
    var nominalTotalBaru = nominalTotalLama;
    var isUbahKolomF = false;
    var uraianBaruInput = (typeof payload.uraianBiayaBaru === 'string') ? payload.uraianBiayaBaru.trim() : "";
    var isUraianBerubah = (uraianBaruInput !== "" && uraianBaruInput !== uraianLama);

    var nominalTotalDitransaksikan = nominalSblm + nominalInputBaru;

    // Validasi ANTI-OVERPAY agar saldo tidak pernah negatif / tidak balance
    if (nominalTotalBaru > 0 && nominalTotalDitransaksikan > nominalTotalBaru) {
      var sisaMaks = Math.max(nominalTotalBaru - nominalSblm, 0);
      return {
        success: false,
        pesan: "Nominal pelimpahan (" + formatRpServer(nominalInputBaru) + ") melebihi sisa dana belum ditransaksikan (" + formatRpServer(sisaMaks) + ")! Transaksi dibatalkan agar balance tetap akurat."
      };
    }

    var sisaSisa = Math.max(nominalTotalBaru - nominalTotalDitransaksikan, 0);
    var statusPenampungan = (nominalTotalDitransaksikan >= nominalTotalBaru && nominalTotalBaru > 0)
      ? "Sudah Ditransaksikan"
      : "Dalam Penampungan";

    var tglNowObj = new Date();
    var tglSekarangStr = Utilities.formatDate(tglNowObj, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");

    // Susun Detail Audit Log Terstruktur
    var detailLogParts = [];
    detailLogParts.push("[" + tglSekarangStr + "] Trx " + formatRpServer(nominalInputBaru) + " oleh " + (userEmail || "User") + " (Debitur: " + namaDebitur + ")");
    detailLogParts.push("Sisa: " + formatRpServer(sisaSisa));

    if (isUbahKolomF && nominalTotalBaru !== nominalTotalLama) {
      detailLogParts.push("UBAH KOLOM F (Total Biaya Awal): " + formatRpServer(nominalTotalLama) + " -> " + formatRpServer(nominalTotalBaru));
    }
    if (isUraianBerubah) {
      detailLogParts.push("Update Uraian (Kolom D): " + uraianBaruInput);
    }
    var rekTujuanStr = formatRekeningTujuanServer(payload.rekeningTujuan, payload.namaPemilikRekening, parsed.sheetName);
    if (rekTujuanStr && rekTujuanStr !== "-") {
      detailLogParts.push("Rek. Tujuan: " + rekTujuanStr);
    }
    if (payload.catatanTambahan && payload.catatanTambahan.trim() !== "") {
      detailLogParts.push("Note Pelimpahan: " + payload.catatanTambahan.trim());
    }

    var logBaru = (logLama ? logLama + "\n" : "") + detailLogParts.join(" | ");

    // Update Kolom D (Uraian) jika diedit user (Kolom F tetap aman tidak disentuh)
    if (isUraianBerubah) {
      sheet.getRange(rowIndex, 4).setValue(uraianBaruInput);
    }
    // Update Kolom F HANYA jika user secara eksplisit mengonfirmasi perubahan Total Biaya (PIN terverifikasi)
    if (isUbahKolomF && nominalTotalBaru !== nominalTotalLama) {
      sheet.getRange(rowIndex, 6).setValue(nominalTotalBaru).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    }

    // Update hanya kolom transaksi: H (tgl pelimpahan), I (status), J (audit log), M (total ditransaksikan)
    sheet.getRange(rowIndex, 8).setValue(tglNowObj).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(rowIndex, 9).setValue(statusPenampungan);
    sheet.getRange(rowIndex, 10).setValue(logBaru);
    sheet.getRange(rowIndex, 13).setValue(nominalTotalDitransaksikan).setNumberFormat('#,##0');

    SpreadsheetApp.flush();

    var statusEmailInfo = "";
    if (payload.kirimEmail) {
      try {
        var penerimaPel = susunOpsiPenerimaEmail(payload.emailNotaris, payload.emailTambahan || payload.cc || "", parsed.sheetName);
        if (penerimaPel.to) {
          var itemData = {
            namaDebitur: namaDebitur,
            sheetName: parsed.sheetName,
            nominalTotal: nominalTotalBaru
          };
          var uraianEmail = isUraianBerubah ? uraianBaruInput : uraianLama;
          if (payload.catatanTambahan && payload.catatanTambahan.trim() !== "") {
            uraianEmail += (uraianEmail ? " | Note: " : "Note: ") + payload.catatanTambahan.trim();
          }
          var payloadEmail = {
            nominalTransaksikan: nominalInputBaru,
            uraianBiayaBaru: uraianEmail,
            rekeningTujuan: payload.rekeningTujuan || "",
            namaPemilikRekening: payload.namaPemilikRekening || "",
            emailNotaris: payload.emailNotaris,
            emailTambahan: payload.emailTambahan || payload.cc || "",
            sisaCustom: sisaSisa,
            tglPelimpahanCustom: tglSekarangStr
          };
          kirimEmailTransaksikanNotaris(itemData, payloadEmail, userEmail);
          statusEmailInfo = " & Email pelimpahan terkirim ke " + penerimaPel.allLabel;
        } else {
          statusEmailInfo = " (Pelimpahan berhasil, alamat email tujuan kosong)";
        }
      } catch (errEmail) {
        statusEmailInfo = " (Pelimpahan berhasil, namun email gagal terkirim: " + errEmail.toString() + ")";
      }
    }

    return {
      success: true,
      pesan: "Pelimpahan dana " + formatRpServer(nominalInputBaru) + " berhasil diproses! Sisa: " + formatRpServer(sisaSisa) + "." + statusEmailInfo,
      dataTrx: {
        id: payload.id,
        sheetName: parsed.sheetName,
        namaDebitur: namaDebitur,
        skimKredit: skimKredit,
        plafon: plafon,
        tglAkad: tglAkadIso,
        uraianBiaya: isUraianBerubah ? uraianBaruInput : uraianLama,
        nominalTrx: nominalInputBaru,
        rekeningTujuan: rekTujuanStr,
        nominalSebelum: nominalSblm,
        nominalTotal: nominalTotalBaru,
        sisaNominal: sisaSisa,
        statusPenampungan: statusPenampungan,
        catatanTambahan: (payload.catatanTambahan || "").trim(),
        actor: userEmail || "User",
        tglPelimpahan: tglSekarangStr,
        refLog: detailLogParts.join(" | ")
      }
    };
  } catch (err) {
    return { success: false, pesan: "Gagal transaksi: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// PEMBATALAN / ROLLBACK TRANSAKSI PELIMPAHAN (TANPA HAPUS RIWAYAT)
// ==========================================
function batalkanPelimpahanDana(payload, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (!payload || payload.pin !== getAppPin()) {
      return { success: false, pesan: "PIN Konfirmasi Salah! Pembatalan Dibatalkan." };
    }

    if (!payload.alasanBatal || payload.alasanBatal.trim() === "") {
      return { success: false, pesan: "Catatan / Alasan pembatalan wajib diisi!" };
    }

    var parsed = parseRowIdSafe(payload.id);
    if (!parsed) return { success: false, pesan: "ID transaksi tidak valid!" };

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(parsed.sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    var rowIndex = parsed.rowIndex;
    var namaDebitur = sheet.getRange(rowIndex, 2).getValue().toString();
    var nominalTotal = parseNominalAman(sheet.getRange(rowIndex, 6).getValue());
    var nominalSblm = parseNominalAman(sheet.getRange(rowIndex, 13).getValue());
    var nominalBatal = parseNominalAman(payload.nominalBatal);

    if (nominalBatal <= 0 || nominalBatal > nominalSblm) {
      return { success: false, pesan: "Nominal pembatalan tidak valid (melebihi saldo yang sudah ditransaksikan: " + formatRpServer(nominalSblm) + ")!" };
    }

    var nominalSetelahBatal = Math.max(nominalSblm - nominalBatal, 0);
    var sisaSetelahBatal = Math.max(nominalTotal - nominalSetelahBatal, 0);
    var statusPenampunganBaru = (nominalSetelahBatal >= nominalTotal && nominalTotal > 0)
      ? "Sudah Ditransaksikan"
      : "Dalam Penampungan";

    var tglNowObj = new Date();
    var tglSekarangStr = Utilities.formatDate(tglNowObj, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");

    var logLama = sheet.getRange(rowIndex, 10).getValue().toString();
    var logPembatalan = "[" + tglSekarangStr + "] PEMBATALAN TRX " + formatRpServer(nominalBatal) +
                        " oleh " + (userEmail || "User") +
                        " (Debitur: " + namaDebitur + ")" +
                        " | Sisa Baru: " + formatRpServer(sisaSetelahBatal) +
                        (payload.refLog ? " | Ref: " + payload.refLog : "") +
                        " | Alasan: " + payload.alasanBatal.trim();

    var logBaru = (logLama ? logLama + "\n" : "") + logPembatalan;

    sheet.getRange(rowIndex, 9).setValue(statusPenampunganBaru);
    sheet.getRange(rowIndex, 10).setValue(logBaru);
    sheet.getRange(rowIndex, 13).setValue(nominalSetelahBatal).setNumberFormat('#,##0');

    SpreadsheetApp.flush();

    return {
      success: true,
      pesan: "Pembatalan transaksi " + formatRpServer(nominalBatal) + " berhasil dicatat! Saldo kembali ke penampungan (Sisa: " + formatRpServer(sisaSetelahBatal) + ")."
    };
  } catch (err) {
    return { success: false, pesan: "Gagal membatalkan transaksi: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function getRiwayatPelimpahanList(id) {
  try {
    var parsed = parseRowIdSafe(id);
    if (!parsed) return { success: false, options: [] };

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(parsed.sheetName);
    if (!sheet) return { success: false, options: [] };

    var rowIndex = parsed.rowIndex;
    var logRaw = sheet.getRange(rowIndex, 10).getValue().toString();
    var lines = logRaw.split("\n");
    var listTrx = [];

    lines.forEach(function(line) {
      if (line.indexOf("Trx Rp") !== -1 && line.indexOf("PEMBATALAN TRX") === -1) {
        listTrx.push(line.trim());
      }
    });

    if (listTrx.length === 0) {
      var tglCol = sheet.getRange(rowIndex, 8).getValue();
      var tglFmt = formatDateToIso(tglCol);
      var nomTrx = parseNominalAman(sheet.getRange(rowIndex, 13).getValue());
      if (nomTrx > 0) {
        listTrx.push("[" + tglFmt + "] Trx " + formatRpServer(nomTrx));
      }
    }

    return { success: true, options: listTrx };
  } catch (err) {
    return { success: false, options: [] };
  }
}

function kirimUlangEmailProses(id, jenisEmail, emailNotaris, selectedLogText, userEmail, emailTambahan) {
  try {
    var parsed = parseRowIdSafe(id);
    if (!parsed) return { success: false, pesan: "ID transaksi tidak valid!" };

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var sheet = ss.getSheetByName(parsed.sheetName);
    if (!sheet) return { success: false, pesan: "Sheet Notaris " + parsed.sheetName + " tidak ditemukan!" };

    var row = sheet.getRange(parsed.rowIndex, 1, 1, 13).getValues()[0];
    var namaDebitur = row[1] ? row[1].toString().trim() : "-";
    var nominalTotal = parseNominalAman(row[5]);
    var nominalTrxTotal = parseNominalAman(row[12]);

    if (jenisEmail === 'pelimpahan') {
      var tglPelimpahanSelected = formatDateToIso(row[7]);
      var nominalPelimpahanSelected = nominalTrxTotal;

      if (selectedLogText) {
        var matchDate = selectedLogText.match(/\[(.*?)\]/);
        if (matchDate && matchDate[1]) {
          tglPelimpahanSelected = matchDate[1];
        }
        var matchNom = selectedLogText.match(/Trx Rp\s*([\d\.,]+)/i);
        if (matchNom && matchNom[1]) {
          nominalPelimpahanSelected = parseNominalAman(matchNom[1]) || nominalTrxTotal;
        }
      }

      var sisaPelimpahan = Math.max(nominalTotal - nominalPelimpahanSelected, 0);

      var itemData = {
        namaDebitur: namaDebitur,
        sheetName: parsed.sheetName,
        nominalTotal: nominalTotal
      };

      var rekParsedLog = "";
      if (selectedLogText) {
        var matchRek = selectedLogText.match(/Rek\.\s*Tujuan:\s*([^|\n]+)/i);
        if (matchRek && matchRek[1]) rekParsedLog = matchRek[1].trim();
      }
      var penerimaResendPel = susunOpsiPenerimaEmail(emailNotaris, emailTambahan || "", parsed.sheetName);
      var payload = {
        nominalTransaksikan: nominalPelimpahanSelected,
        uraianBiayaBaru: row[3] ? row[3].toString().trim() : "",
        rekeningTujuan: rekParsedLog,
        emailNotaris: emailNotaris,
        emailTambahan: emailTambahan || "",
        sisaCustom: sisaPelimpahan,
        tglPelimpahanCustom: tglPelimpahanSelected
      };

      kirimEmailTransaksikanNotaris(itemData, payload, userEmail);
      return {
        success: true,
        pesan: "Email Pelimpahan Tanggal " + tglPelimpahanSelected + " (" + namaDebitur + ") berhasil terkirim ke " + penerimaResendPel.allLabel + "!"
      };
    } else {
      var formObj = {
        notaris: parsed.sheetName,
        namaDebitur: namaDebitur,
        tglAkad: formatDateToIso(row[2]),
        uraianBiaya: row[3] ? row[3].toString().trim() : "-",
        nominal: nominalTotal,
        catatanAlko: row[6] ? row[6].toString().trim() : "-",
        skimKredit: row[10] ? row[10].toString().trim() : "-",
        plafon: parseNominalAman(row[11]),
        emailNotaris: emailNotaris,
        emailTambahan: emailTambahan || ""
      };
      var penerimaResendRek = susunOpsiPenerimaEmail(emailNotaris, emailTambahan || "", parsed.sheetName);
      kirimEmailRekapNotaris(formObj, userEmail);
      return { success: true, pesan: "Email Rekap Akad Baru (" + namaDebitur + ") berhasil dikirim ulang ke " + penerimaResendRek.allLabel + "!" };
    }
  } catch (err) {
    return { success: false, pesan: "Gagal kirim ulang email: " + err.toString() };
  }
}

// ==========================================
// PDF GENERATOR: SLIP RENCANA / BUKTI / CETAK ULANG / AUDIT
// ==========================================
function generateSlipPelimpahanPDF(payload) {
  try {
    if (!payload) return { success: false, pesan: "Data slip kosong!" };

    var mode = (payload.mode || "RENCANA").toUpperCase();
    var isPembatalan = payload.isPembatalan === true;
    var nomUtama = parseNominalAman(payload.nominalUtama);
    var totalBiaya = parseNominalAman(payload.totalBiaya);
    var sudahSebelum = parseNominalAman(payload.sudahSebelum);
    var sisaSetelah = (typeof payload.sisaSetelah !== 'undefined')
      ? parseNominalAman(payload.sisaSetelah)
      : (isPembatalan
          ? Math.max(totalBiaya - Math.max(sudahSebelum - nomUtama, 0), 0)
          : Math.max(totalBiaya - (sudahSebelum + nomUtama), 0));

    var judul = "LAMPIRAN TRANSAKSI PELIMPAHAN DANA";
    var labelNom = "Nominal yang Akan Ditransaksikan";
    if (mode === "BUKTI") {
      judul = "BUKTI PELIMPAHAN DANA NOTARIS";
      labelNom = "Nominal Ditransaksikan";
    } else if (mode === "REPRINT") {
      judul = isPembatalan ? "BUKTI PEMBATALAN PELIMPAHAN (CETAK ULANG)" : "BUKTI PELIMPAHAN DANA (CETAK ULANG)";
      labelNom = isPembatalan ? "Nominal Dibatalkan / Dikembalikan" : "Nominal Ditransaksikan";
    } else if (mode === "AUDIT") {
      judul = "ARSIP RIWAYAT AUDIT LOG TRANSAKSI";
      labelNom = "Total Terbayar";
    }

    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + " WIB";
    var refNum = payload.noRef || ("SLIP-" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmmss"));

    var slipObj = {
      mode: mode,
      isPembatalan: isPembatalan,
      judulDokumen: judul,
      labelNominalUtama: labelNom,
      noRef: refNum,
      tglCetak: nowStr,
      tglTransaksi: payload.tglTransaksi || nowStr,
      notaris: payload.notaris || "-",
      namaDebitur: payload.namaDebitur || "-",
      skimKredit: payload.skimKredit || "-",
      plafonFmt: formatRpServer(payload.plafon),
      tglAkad: payload.tglAkad || "-",
      statusLabel: payload.statusLabel || "Dalam Penampungan",
      nominalUtamaFmt: formatRpServer(nomUtama),
      terbilang: terbilangRupiahServer(nomUtama),
      totalBiayaFmt: formatRpServer(totalBiaya),
      sudahSebelumFmt: formatRpServer(sudahSebelum),
      sisaSetelahFmt: formatRpServer(sisaSetelah),
      uraianBiaya: payload.uraianBiaya || "-",
      catatan: payload.catatan || "-",
      refLog: payload.refLog || "",
      logLines: payload.logLines || [],
      showUraian: (payload.showUraian !== false),
      showCatatan: (payload.showCatatan !== false),
      showLog: (typeof payload.showLog === 'boolean') ? payload.showLog : (mode === "AUDIT"),
      rekeningTujuan: formatRekeningTujuanServer(payload.rekeningTujuan, payload.namaPemilikRekening, payload.notaris),
      actor: payload.actor || "User"
    };

    var template = HtmlService.createTemplateFromFile('SlipPelimpahanPDF');
    template.slip = slipObj;

    var htmlContent = template.evaluate().getContent();
    var safeDeb = (slipObj.namaDebitur || "Debitur").replace(/[^a-zA-Z0-9]/g, "_").substring(0, 28);
    var prefixFile = (mode === "RENCANA") ? "Lampiran_Transaksi_" : ((mode === "REPRINT") ? "Reprint_Slip_" : ((mode === "AUDIT") ? "Audit_Log_" : "Bukti_Trx_"));
    var fileName = prefixFile + safeDeb + "_" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmm") + ".pdf";

    var blob = Utilities.newBlob(htmlContent, 'text/html', 'Slip.html').getAs('application/pdf');
    blob.setName(fileName);

    return {
      success: true,
      base64: Utilities.base64Encode(blob.getBytes()),
      filename: fileName
    };
  } catch (err) {
    return { success: false, pesan: "Gagal membuat PDF Slip: " + err.toString() };
  }
}

// ==========================================
// PDF GENERATOR: LAPORAN REKAPITULASI
// ==========================================
function generateLaporanPDF(filters) {
  try {
    var dataRes = getSemuaData();
    if (!dataRes.success) return { success: false, pesan: dataRes.pesan };

    filters = filters || {};
    var kw = (filters.keyword || "").toLowerCase().trim();
    var notaris = filters.notaris || "";
    var stPenampungan = filters.status || "";
    var showKpi = filters.showKpi !== false;

    var filteredData = dataRes.data.filter(function(item) {
      var matchKw = (kw === "") ||
                    (item.namaDebitur && item.namaDebitur.toLowerCase().indexOf(kw) !== -1) ||
                    (item.uraianBiaya && item.uraianBiaya.toLowerCase().indexOf(kw) !== -1) ||
                    (item.skimKredit && item.skimKredit.toLowerCase().indexOf(kw) !== -1);

      var matchNotaris = (notaris === "") || (item.sheetName === notaris);
      var matchPenampungan = (stPenampungan === "") || (item.statusPenampungan === stPenampungan);

      return matchKw && matchNotaris && matchPenampungan;
    });

    var summaryFiltered = {
      GRAND_TOTAL: 0,
      TOTAL_DITANSAKSIKAN: 0,
      TOTAL_PENDING: 0,
      DANA_ESTIM: dataRes.summary.DANA_ESTIM,
      TIMESTAMP_ESTIM: dataRes.summary.TIMESTAMP_ESTIM
    };

    filteredData.forEach(function(item) {
      summaryFiltered.GRAND_TOTAL += item.nominal;
      summaryFiltered.TOTAL_DITANSAKSIKAN += item.nominalDitransaksikan;
      summaryFiltered.TOTAL_PENDING += item.sisaNominal;
    });

    var txtFilterInfo = [];
    if (notaris) txtFilterInfo.push("Notaris: " + notaris);
    if (stPenampungan) txtFilterInfo.push("Status: " + stPenampungan);
    if (kw) txtFilterInfo.push("Kata Kunci: '" + kw + "'");
    var filterLabel = txtFilterInfo.length > 0 ? txtFilterInfo.join(" | ") : "Semua Data (Tanpa Filter)";

    var template = HtmlService.createTemplateFromFile('LaporanPDF');
    template.allData = filteredData;
    template.summary = summaryFiltered;
    template.filterLabel = filterLabel;
    template.showKpi = showKpi;
    template.tglCetak = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + " WIB";

    var htmlContent = template.evaluate().getContent();
    var blob = Utilities.newBlob(htmlContent, 'text/html', 'Laporan.html').getAs('application/pdf');
    blob.setName("Laporan_Akad_" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmm") + ".pdf");

    return {
      success: true,
      base64: Utilities.base64Encode(blob.getBytes()),
      filename: blob.getName()
    };
  } catch (err) {
    return { success: false, pesan: "Gagal membuat PDF: " + err.toString() };
  }
}

// ==========================================
// SYSTEM DIAGNOSTIC & OTORISASI PAKSA
// ==========================================
function pancinganOtorisasiPaksa() {
  Logger.log("=== MEMULAI RESET & OTORISASI PAKSA ===");

  var unreadCount = GmailApp.getInboxUnreadCount();
  Logger.log("1. Akses GmailApp Sukses | Email Unread: " + unreadCount);

  var ssUser = SpreadsheetApp.openById(ID_SPREADSHEET_USER);
  var sheetUser = ssUser.getSheetByName("Master User") || ssUser.getSheets()[0];
  Logger.log("2. Akses Spreadsheet Master User BARU Sukses: " + ssUser.getName() + " -> Sheet: " + sheetUser.getName());

  var ssNotaris = SpreadsheetApp.openById(ID_SPREADSHEET);
  Logger.log("3. Akses Spreadsheet Notaris Sukses: " + ssNotaris.getName());

  var emailEksekutor = Session.getEffectiveUser().getEmail();
  var sisaQuota = MailApp.getRemainingDailyQuota();
  Logger.log("4. Email Eksekutor: " + emailEksekutor + " | Quota Email: " + sisaQuota);

  return "BERHASIL DI-OTORISASI OLEH: " + emailEksekutor;
}

function cekKesiapanAplikasiPublik() {
  var laporan = [];
  var emailEksekutor = Session.getEffectiveUser().getEmail();
  laporan.push("1. Executed As (Developer): " + emailEksekutor);

  try {
    var ssNotaris = SpreadsheetApp.openById(ID_SPREADSHEET);
    laporan.push("2. Database Transaksi (" + ssNotaris.getName() + "): STATUS OK ✅");
  } catch (e) {
    laporan.push("2. Database Transaksi ERROR ❌: " + e.toString());
  }

  try {
    var ssUser = SpreadsheetApp.openById(ID_SPREADSHEET_USER);
    var sheetUser = ssUser.getSheetByName("Master User");
    if (sheetUser) {
      laporan.push("3. Database Master User Baru (" + ssUser.getName() + " -> Tab 'Master User'): STATUS OK ✅");
    } else {
      laporan.push("3. Database Master User Baru ERROR ❌: Tab 'Master User' tidak ditemukan!");
    }
  } catch (e) {
    laporan.push("3. Database Master User Baru ERROR ❌: " + e.toString());
  }

  try {
    var sisaQuota = MailApp.getRemainingDailyQuota();
    laporan.push("4. Sisa Kuota Kirim Email Developer: " + sisaQuota + " email/hari ✅");
  } catch (e) {
    laporan.push("4. Layanan Email ERROR ❌: " + e.toString());
  }

  Logger.log(laporan.join("\n"));
  return laporan.join("\n");
}
