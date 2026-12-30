// ==========================================
// FILE: Code.gs
// KONFIGURASI DATABASE SPREADSHEET & CORE API
// ==========================================

// 1. Spreadsheet Transaksi & Rekap Akad Notaris (Database Transaksi Utama)
const ID_SPREADSHEET = "1e56uAKiYKYElogntjKyeMYjJqsk8IdG86yfLS3qAy2M";

// 2. Spreadsheet Centralized Master User (Khusus User & Akses Login)
const ID_SPREADSHEET_USER = "1W1-NRQdacfBkkXUjxsO3BK286MDz7HNJD0JDgOegRDs";

// 3. PIN Default Konfirmasi Pelimpahan (Bisa di-override dari PropertiesService)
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
      .setTitle('Aplikasi Input Akad Notaris')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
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
      var nominal = 0;

      if (typeof valRaw === 'number') {
        nominal = valRaw;
      } else if (valRaw) {
        var cleanStr = valRaw.toString().replace(/[^0-9]/g, '');
        nominal = parseFloat(cleanStr) || 0;
      }
      
      var ts = sheetRekap.getRange("E5").getValue() ? sheetRekap.getRange("E5").getValue().toString() : "-";

      if (nominal === 0) {
        var props = PropertiesService.getScriptProperties();
        var propVal = parseFloat(props.getProperty("DANA_ESTIM_VAL")) || 0;
        if (propVal > 0) nominal = propVal;
      }

      return { nominal: nominal, timestamp: ts };
    }
  } catch (e) {
    Logger.log("Error getDanaEstimProps: " + e.toString());
  }

  var props = PropertiesService.getScriptProperties();
  return {
    nominal: parseFloat(props.getProperty("DANA_ESTIM_VAL")) || 0,
    timestamp: props.getProperty("DANA_ESTIM_TS") || "-"
  };
}

function simpanDanaEstim(nominalInput, timestampCustom) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ts = timestampCustom || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + " WIB";
    var nominalVal = parseFloat(nominalInput) || 0;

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

    return { success: true, pesan: "Data terupdate! Database dan aplikasi telah sinkron sempurna." };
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
    if (val !== "" && val.toLowerCase() !== "nama debitur" && !val.toLowerCase().includes("rekap tagihan")) {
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
    if (val !== "" && val.toLowerCase() !== "nama debitur" && !val.toLowerCase().includes("rekap tagihan")) {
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
    var notarisList = ["DEVI ANANJI", "DWIE PONNY S", "JULI CRISTIE"];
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

    notarisList.forEach(function(sheetName) {
      var sheet = ss.getSheetByName(sheetName);
      if (!sheet) return;
      
      var lastRow = sheet.getLastRow();
      if (lastRow < 4) return;
      
      var range = sheet.getRange(4, 1, Math.max(lastRow - 3, 1), 13);
      var values = range.getValues();
      
      for (var i = 0; i < values.length; i++) {
        var row = values[i];
        var namaDebitur = row[1] ? row[1].toString().trim() : "";
        if (!namaDebitur || namaDebitur.toLowerCase() === "nama debitur" || namaDebitur.toLowerCase().includes("rekap tagihan")) continue;
        
        var rowIndex = 4 + i;
        var tglAkadFormatted = formatDateToIso(row[2]);
        var uraianBiaya = row[3] ? row[3].toString().trim() : "-";
        var subNominal = row[4] ? row[4].toString().trim() : "-";
        var nominal = parseFloat(row[5]) || 0;
        var catatanAlko = row[6] ? row[6].toString().trim() : "-";
        var tglPelimpahanFormatted = formatDateToIso(row[7]);
        var statusRaw = row[8] ? row[8].toString().trim() : "Dalam Penampungan";
        var statusPenampungan = (statusRaw === "Sudah Ditransaksikan") ? "Sudah Ditransaksikan" : "Dalam Penampungan";
        var statusBerkas = (statusRaw === "Selesai") ? "Selesai" : "In Progress";
        var diinputOleh = row[9] ? row[9].toString().trim() : "-";
        var skimKredit = row[10] ? row[10].toString().trim() : "-";
        var plafon = parseFloat(row[11]) || 0;
        var nominalDitransaksikan = parseFloat(row[12]) || (statusPenampungan === "Sudah Ditransaksikan" ? nominal : 0);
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

    rekapSummary.TOTAL_PENDING = rekapSummary.GRAND_TOTAL - rekapSummary.TOTAL_DITANSAKSIKAN;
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

    var nextRow = getNextAvailableRow(sheet);
    var noUrut = countExistingDebitur(sheet) + 1;
    var nomFmt = "Rp " + (parseFloat(form.nominal) || 0).toLocaleString("id-ID");
    var timeStampLog = "[" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yy HH:mm") + "] Input Baru oleh " + (userEmail || "User") +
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
      parseFloat(form.nominal) || 0,
      form.catatanAlko || "-",
      "",
      "Dalam Penampungan",
      timeStampLog,
      form.skimKredit || "-",
      parseFloat(form.plafon) || 0,
      0
    ]]);

    sheet.getRange(nextRow, 3).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(nextRow, 6).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
    sheet.getRange(nextRow, 12).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');

    SpreadsheetApp.flush();

    var statusEmailInfo = "";
    if (form.kirimEmail && form.emailNotaris) {
      try {
        kirimEmailRekapNotaris(form, userEmail);
        statusEmailInfo = " & Email rekap berhasil terkirim ke " + form.emailNotaris;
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

      var nextRow = getNextAvailableRow(sheet);
      var noUrut = countExistingDebitur(sheet) + 1;
      var nomFmt = "Rp " + (parseFloat(item.nominal) || 0).toLocaleString("id-ID");
      var timeStampLog = "[" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yy HH:mm") + "] Excel Import oleh " + (userEmail || "User") +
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
        parseFloat(item.nominal) || 0,
        item.catatanAlko || "-",
        "",
        "Dalam Penampungan",
        timeStampLog,
        item.skimKredit || "-",
        parseFloat(item.plafon) || 0,
        0
      ]]);

      sheet.getRange(nextRow, 3).setNumberFormat('yyyy-mm-dd');
      sheet.getRange(nextRow, 6).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');
      sheet.getRange(nextRow, 12).setNumberFormat('_-Rp* #,##0.00_-;_-Rp* (#,##0.00)_-;_-Rp* "-"??_-;_-@_-');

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
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var parts = payload.id.split("_");
    var sheetName = parts[0];
    var rowIndex = parseInt(parts[1]);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    var nomFmt = "Rp " + (parseFloat(payload.nominal) || 0).toLocaleString("id-ID");
    var timeStampLog = "[" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yy HH:mm") + "] Edit Full oleh " + (userEmail || "User") +
                       " | Debitur: " + payload.namaDebitur +
                       " | Total Baru: " + nomFmt +
                       " | Rincian: " + (payload.uraianBiaya || "-");
    var logLama = sheet.getRange(rowIndex, 10).getValue().toString();
    var logBaru = logLama + "\n" + timeStampLog;

    var tglAkadVal = payload.tglAkad ? new Date(payload.tglAkad) : sheet.getRange(rowIndex, 3).getValue();

    sheet.getRange(rowIndex, 2).setValue(payload.namaDebitur);
    sheet.getRange(rowIndex, 3).setValue(tglAkadVal).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(rowIndex, 4).setValue(payload.uraianBiaya || "-");
    sheet.getRange(rowIndex, 6).setValue(parseFloat(payload.nominal) || 0);
    sheet.getRange(rowIndex, 7).setValue(payload.catatanAlko || "-");
    sheet.getRange(rowIndex, 9).setValue(payload.statusPenampungan || "Dalam Penampungan");
    sheet.getRange(rowIndex, 10).setValue(logBaru);
    sheet.getRange(rowIndex, 11).setValue(payload.skimKredit || "-");
    sheet.getRange(rowIndex, 12).setValue(parseFloat(payload.plafon) || 0);

    SpreadsheetApp.flush();

    var statusEmailInfo = "";
    if (payload.kirimEmail && payload.emailNotaris) {
      try {
        payload.notaris = sheetName;
        kirimEmailRekapNotaris(payload, userEmail);
        statusEmailInfo = " & Email update terkirim ke " + payload.emailNotaris;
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

function hapusTransaksi(id) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var parts = id.split("_");
    var sheetName = parts[0];
    var rowIndex = parseInt(parts[1]);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    sheet.deleteRow(rowIndex);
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
  var nominalFmt = "Rp " + (parseFloat(form.nominal) || 0).toLocaleString("id-ID");
  var plafonFmt = "Rp " + (parseFloat(form.plafon) || 0).toLocaleString("id-ID");

  var htmlBody = `
    <div style="font-family: 'Segoe UI', Helvetica, Arial, sans-serif; background-color: #f1f5f9; padding: 25px 15px;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.08); border: 1px solid #e2e8f0;">
        
        <div style="background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); padding: 25px; text-align: center; color: #ffffff;">
          <h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: 0.5px;">APLIKASI INPUT AKAD NOTARIS</h2>
          <p style="margin: 5px 0 0 0; font-size: 13px; color: #bfdbfe;">Pemberitahuan Pendaftaran Akad Baru</p>
        </div>

        <div style="padding: 25px;">
          <p style="font-size: 14px; color: #334155; margin-top: 0;">Yth. Notaris <strong>${form.notaris}</strong>,</p>
          <p style="font-size: 13px; color: #64748b; line-height: 1.5;">Berikut adalah rincian pendaftaran biaya akad kredit baru yang telah dicatatkan:</p>

          <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden;">
            <tr style="background-color: #e2e8f0;">
              <th colspan="2" style="padding: 10px 15px; text-align: left; font-size: 13px; color: #1e293b; font-weight: 700;">RINCIAN TRANSAKSI DEBITUR</th>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; width: 40%; border-bottom: 1px solid #e2e8f0;">Nama Debitur</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #0f172a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${form.namaDebitur}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Skim Kredit</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #2563eb; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${form.skimKredit || '-'}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Plafon Kredit</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #059669; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${plafonFmt}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Tanggal Akad</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${form.tglAkad}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Total Biaya Akad</td>
              <td style="padding: 10px 15px; font-size: 14px; color: #1e3a8a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${nominalFmt}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b;">Uraian Biaya</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #334155;">${form.uraianBiaya || '-'}</td>
            </tr>
          </table>

          <p style="font-size: 12px; color: #94a3b8; margin-bottom: 0; text-align: center;">Dicatat oleh: ${userEmail || 'System User'}</p>
        </div>

        <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px; text-align: center; font-size: 11px; color: #64748b;">
          <strong style="color: #1e293b; font-size: 12px; letter-spacing: 0.5px;">DEVELOPED BY ARDINAKA DIGITAL</strong><br>
          <span style="display: inline-block; margin-top: 4px;">Solusi Digitalisasi & Otomasi Sistem Terpercaya</span><br>
          <div style="margin-top: 8px; font-size: 12px;">
            📧 <a href="mailto:ardinakadigital@gmail.com" style="color: #2563eb; text-decoration: none; font-weight: 600;">ardinakadigital@gmail.com</a> | 
            📞 <a href="tel:08112928286" style="color: #2563eb; text-decoration: none; font-weight: 600;">08112928286</a>
          </div>
        </div>

      </div>
    </div>
  `;

  MailApp.sendEmail({
    to: form.emailNotaris,
    subject: subject,
    htmlBody: htmlBody
  });
}

function kirimEmailTransaksikanNotaris(item, payload, userEmail) {
  var subject = "💸 INFORMASI PELIMPAHAN DANA AKAD NOTARIS - " + item.namaDebitur.toUpperCase();
  var nominalTrxFmt = "Rp " + (parseFloat(payload.nominalTransaksikan) || 0).toLocaleString("id-ID");
  var nominalTotalFmt = "Rp " + (parseFloat(item.nominalTotal) || 0).toLocaleString("id-ID");
  
  var sisaStlh = typeof payload.sisaCustom !== 'undefined' 
    ? payload.sisaCustom 
    : Math.max((parseFloat(item.nominalTotal) || 0) - (parseFloat(payload.nominalTransaksikan) || 0), 0);
  
  var sisaStlhFmt = "Rp " + sisaStlh.toLocaleString("id-ID");
  var tglPelimpahanFmt = payload.tglPelimpahanCustom || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");

  var htmlBody = `
    <div style="font-family: 'Segoe UI', Helvetica, Arial, sans-serif; background-color: #f1f5f9; padding: 25px 15px;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.08); border: 1px solid #e2e8f0;">
        
        <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 25px; text-align: center; color: #ffffff;">
          <h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: 0.5px;">APLIKASI INPUT AKAD NOTARIS</h2>
          <p style="margin: 5px 0 0 0; font-size: 13px; color: #d1fae5;">Pemberitahuan Pelimpahan Dana Transaksi</p>
        </div>

        <div style="padding: 25px;">
          <p style="font-size: 14px; color: #334155; margin-top: 0;">Yth. Notaris <strong>${item.sheetName}</strong>,</p>
          <p style="font-size: 13px; color: #64748b; line-height: 1.5;">Pemberitahuan pelimpahan dana penampungan untuk debitur berikut telah berhasil diproses:</p>

          <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden;">
            <tr style="background-color: #e2e8f0;">
              <th colspan="2" style="padding: 10px 15px; text-align: left; font-size: 13px; color: #1e293b; font-weight: 700;">RINCIAN PELIMPAHAN DANA</th>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; width: 40%; border-bottom: 1px solid #e2e8f0;">Nama Debitur</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #0f172a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${item.namaDebitur}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Tanggal Pelimpahan</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #0d6efd; font-weight: 700; border-bottom: 1px solid #e2e8f0;">📅 ${tglPelimpahanFmt}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Nominal Pelimpahan</td>
              <td style="padding: 10px 15px; font-size: 14px; color: #059669; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${nominalTrxFmt}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Total Nominal Biaya</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${nominalTotalFmt}</td>
            </tr>
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Sisa Belum Ditransaksikan</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #dc2626; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${sisaStlhFmt}</td>
            </tr>
            ${payload.uraianBiayaBaru ? `
            <tr>
              <td style="padding: 10px 15px; font-size: 13px; color: #64748b;">Catatan / Uraian Biaya</td>
              <td style="padding: 10px 15px; font-size: 13px; color: #334155;">${payload.uraianBiayaBaru}</td>
            </tr>` : ''}
          </table>

          <p style="font-size: 12px; color: #94a3b8; margin-bottom: 0; text-align: center;">Diproses oleh: ${userEmail || 'System User'}</p>
        </div>

        <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px; text-align: center; font-size: 11px; color: #64748b;">
          <strong style="color: #1e293b; font-size: 12px; letter-spacing: 0.5px;">DEVELOPED BY ARDINAKA DIGITAL</strong><br>
          <span style="display: inline-block; margin-top: 4px;">Solusi Digitalisasi & Otomasi Sistem Terpercaya</span><br>
          <div style="margin-top: 8px; font-size: 12px;">
            📧 <a href="mailto:ardinakadigital@gmail.com" style="color: #2563eb; text-decoration: none; font-weight: 600;">ardinakadigital@gmail.com</a> | 
            📞 <a href="tel:08112928286" style="color: #2563eb; text-decoration: none; font-weight: 600;">08112928286</a>
          </div>
        </div>

      </div>
    </div>
  `;

  MailApp.sendEmail({
    to: payload.emailNotaris,
    subject: subject,
    htmlBody: htmlBody
  });
}

// PROSES PELIMPAHAN DANA + REVISI ITEM / CORET / NOMINAL BARU + AUDIT LOG LENGKAP
function prosesTransaksikanDana(payload, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (payload.pin !== getAppPin()) {
      return { success: false, pesan: "PIN Konfirmasi Salah! Transaksi Dibatalkan." };
    }

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var parts = payload.id.split("_");
    var sheetName = parts[0];
    var rowIndex = parseInt(parts[1]);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    var namaDebitur = sheet.getRange(rowIndex, 2).getValue().toString();
    var nominalTotalLama = parseFloat(sheet.getRange(rowIndex, 6).getValue()) || 0;
    var nominalSblm = parseFloat(sheet.getRange(rowIndex, 13).getValue()) || 0;
    var nominalInputBaru = parseFloat(payload.nominalTransaksikan) || 0;
    var nominalTotalDitransaksikan = nominalSblm + nominalInputBaru;

    // Cek jika ada update total biaya akibat perubahan nominal rincian / coret item
    var nominalTotalBaru = (typeof payload.totalBiayaBaru !== 'undefined' && payload.totalBiayaBaru !== null)
      ? parseFloat(payload.totalBiayaBaru)
      : nominalTotalLama;

    var statusPenampungan = (nominalTotalDitransaksikan >= nominalTotalBaru && nominalTotalBaru > 0) 
      ? "Sudah Ditransaksikan" 
      : "Dalam Penampungan";

    var tglNowObj = new Date();
    var tglSekarangStr = Utilities.formatDate(tglNowObj, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");

    // Susun Detail Audit Log
    var detailLogParts = [];
    detailLogParts.push("[" + tglSekarangStr + "] Trx Rp " + nominalInputBaru.toLocaleString("id-ID") + " oleh " + (userEmail || "User") + " (Debitur: " + namaDebitur + ")");
    
    if (nominalTotalBaru !== nominalTotalLama) {
      detailLogParts.push("Revisi Total Biaya: Rp " + nominalTotalLama.toLocaleString("id-ID") + " -> Rp " + nominalTotalBaru.toLocaleString("id-ID"));
    }
    if (payload.uraianBiayaBaru) {
      detailLogParts.push("Rincian: " + payload.uraianBiayaBaru);
    }
    if (payload.catatanTambahan && payload.catatanTambahan.trim() !== "") {
      detailLogParts.push("Note Pelimpahan: " + payload.catatanTambahan.trim());
    }

    var logLama = sheet.getRange(rowIndex, 10).getValue().toString();
    var logBaru = logLama + "\n" + detailLogParts.join(" | ");

    // Update Kolom D (Uraian Biaya) jika ada perubahan
    if (payload.uraianBiayaBaru) {
      sheet.getRange(rowIndex, 4).setValue(payload.uraianBiayaBaru);
    }

    // Update Kolom F (Total Biaya) jika berubah
    if (nominalTotalBaru !== nominalTotalLama) {
      sheet.getRange(rowIndex, 6).setValue(nominalTotalBaru);
    }

    sheet.getRange(rowIndex, 8).setValue(tglNowObj).setNumberFormat('yyyy-mm-dd'); 
    sheet.getRange(rowIndex, 9).setValue(statusPenampungan);
    sheet.getRange(rowIndex, 10).setValue(logBaru); 
    sheet.getRange(rowIndex, 13).setValue(nominalTotalDitransaksikan);

    SpreadsheetApp.flush();

    var sisaSisa = Math.max(nominalTotalBaru - nominalTotalDitransaksikan, 0);

    var statusEmailInfo = "";
    if (payload.kirimEmail && payload.emailNotaris) {
      try {
        var itemData = {
          namaDebitur: namaDebitur,
          sheetName: sheetName,
          nominalTotal: nominalTotalBaru
        };
        var uraianEmail = payload.uraianBiayaBaru || "";
        if (payload.catatanTambahan && payload.catatanTambahan.trim() !== "") {
          uraianEmail += (uraianEmail ? " | Note: " : "Note: ") + payload.catatanTambahan.trim();
        }
        var payloadEmail = {
          nominalTransaksikan: nominalInputBaru,
          uraianBiayaBaru: uraianEmail,
          emailNotaris: payload.emailNotaris,
          sisaCustom: sisaSisa,
          tglPelimpahanCustom: tglSekarangStr
        };
        kirimEmailTransaksikanNotaris(itemData, payloadEmail, userEmail);
        statusEmailInfo = " & Email pelimpahan terkirim ke " + payload.emailNotaris;
      } catch (errEmail) {
        statusEmailInfo = " (Catatan: Pelimpahan berhasil, namun email gagal terkirim: " + errEmail.toString() + ")";
      }
    }

    return { 
      success: true, 
      pesan: "Pelimpahan dana Rp " + nominalInputBaru.toLocaleString("id-ID") + " berhasil diproses!" + statusEmailInfo,
      dataTrx: {
        sheetName: sheetName,
        namaDebitur: namaDebitur,
        nominalTrx: nominalInputBaru,
        nominalTotal: nominalTotalBaru,
        sisaNominal: sisaSisa,
        tglPelimpahan: tglSekarangStr
      }
    };
  } catch (err) {
    return { success: false, pesan: "Gagal transaksi: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// FUNGSI BARU: PEMBATALAN / ROLLBACK TRANSAKSI PELIMPAHAN (TANPA HAPUS RIWAYAT)
// ==========================================
function batalkanPelimpahanDana(payload, userEmail) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (payload.pin !== getAppPin()) {
      return { success: false, pesan: "PIN Konfirmasi Salah! Pembatalan Dibatalkan." };
    }

    if (!payload.alasanBatal || payload.alasanBatal.trim() === "") {
      return { success: false, pesan: "Catatan / Alasan pembatalan wajib diisi!" };
    }

    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var parts = payload.id.split("_");
    var sheetName = parts[0];
    var rowIndex = parseInt(parts[1]);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { success: false, pesan: "Sheet tidak ditemukan!" };

    var namaDebitur = sheet.getRange(rowIndex, 2).getValue().toString();
    var nominalTotal = parseFloat(sheet.getRange(rowIndex, 6).getValue()) || 0;
    var nominalSblm = parseFloat(sheet.getRange(rowIndex, 13).getValue()) || 0;
    var nominalBatal = parseFloat(payload.nominalBatal) || 0;

    if (nominalBatal <= 0 || nominalBatal > nominalSblm) {
      return { success: false, pesan: "Nominal pembatalan tidak valid (melebihi saldo yang sudah ditransaksikan)!" };
    }

    var nominalSetelahBatal = Math.max(nominalSblm - nominalBatal, 0);
    var statusPenampunganBaru = (nominalSetelahBatal >= nominalTotal && nominalTotal > 0) 
      ? "Sudah Ditransaksikan" 
      : "Dalam Penampungan";

    var tglNowObj = new Date();
    var tglSekarangStr = Utilities.formatDate(tglNowObj, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");

    var logLama = sheet.getRange(rowIndex, 10).getValue().toString();
    var logPembatalan = "[" + tglSekarangStr + "] PEMBATALAN TRX Rp " + nominalBatal.toLocaleString("id-ID") +
                        " oleh " + (userEmail || "User") +
                        " (Debitur: " + namaDebitur + ")" +
                        (payload.refLog ? " | Ref: " + payload.refLog : "") +
                        " | Alasan: " + payload.alasanBatal.trim();

    var logBaru = logLama + "\n" + logPembatalan;

    sheet.getRange(rowIndex, 9).setValue(statusPenampunganBaru);
    sheet.getRange(rowIndex, 10).setValue(logBaru);
    sheet.getRange(rowIndex, 13).setValue(nominalSetelahBatal);

    SpreadsheetApp.flush();

    return {
      success: true,
      pesan: "Pembatalan transaksi Rp " + nominalBatal.toLocaleString("id-ID") + " berhasil dicatat! Saldo kembali ke penampungan dan riwayat lama tetap tersimpan."
    };
  } catch (err) {
    return { success: false, pesan: "Gagal membatalkan transaksi: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function getRiwayatPelimpahanList(id) {
  try {
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var parts = id.split("_");
    var sheetName = parts[0];
    var rowIndex = parseInt(parts[1]);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { success: false, options: [] };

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
      var nomTrx = parseFloat(sheet.getRange(rowIndex, 13).getValue()) || 0;
      if (nomTrx > 0) {
        listTrx.push("[" + tglFmt + "] Trx Rp " + nomTrx.toLocaleString("id-ID"));
      }
    }

    return { success: true, options: listTrx };
  } catch (err) {
    return { success: false, options: [] };
  }
}

function kirimUlangEmailProses(id, jenisEmail, emailNotaris, selectedLogText, userEmail) {
  try {
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET);
    var parts = id.split("_");
    var sheetName = parts[0];
    var rowIndex = parseInt(parts[1]);
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { success: false, pesan: "Sheet Notaris " + sheetName + " tidak ditemukan!" };

    var row = sheet.getRange(rowIndex, 1, 1, 13).getValues()[0];
    var namaDebitur = row[1] ? row[1].toString().trim() : "-";
    var nominalTotal = parseFloat(row[5]) || 0;
    var nominalTrxTotal = parseFloat(row[12]) || 0;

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
          var cleanNom = matchNom[1].replace(/\./g, '').replace(',', '.');
          nominalPelimpahanSelected = parseFloat(cleanNom) || nominalTrxTotal;
        }
      }

      var sisaPelimpahan = Math.max(nominalTotal - nominalPelimpahanSelected, 0);

      var itemData = {
        namaDebitur: namaDebitur,
        sheetName: sheetName,
        nominalTotal: nominalTotal
      };

      var payload = {
        nominalTransaksikan: nominalPelimpahanSelected,
        uraianBiayaBaru: row[3] ? row[3].toString().trim() : "",
        emailNotaris: emailNotaris,
        sisaCustom: sisaPelimpahan,
        tglPelimpahanCustom: tglPelimpahanSelected
      };

      kirimEmailTransaksikanNotaris(itemData, payload, userEmail);
      return { 
        success: true, 
        pesan: "Email Pelimpahan Tanggal " + tglPelimpahanSelected + " (" + namaDebitur + ") berhasil terkirim ke " + emailNotaris + "!"
      };
    } else {
      var formObj = {
        notaris: sheetName,
        namaDebitur: namaDebitur,
        tglAkad: formatDateToIso(row[2]),
        uraianBiaya: row[3] ? row[3].toString().trim() : "-",
        nominal: nominalTotal,
        catatanAlko: row[6] ? row[6].toString().trim() : "-",
        skimKredit: row[10] ? row[10].toString().trim() : "-",
        plafon: parseFloat(row[11]) || 0,
        emailNotaris: emailNotaris
      };
      kirimEmailRekapNotaris(formObj, userEmail);
      return { success: true, pesan: "Email Rekap Akad Baru (" + namaDebitur + ") berhasil dikirim ulang ke " + emailNotaris + "!" };
    }
  } catch (err) {
    return { success: false, pesan: "Gagal kirim ulang email: " + err.toString() };
  }
}

// ==========================================
// PDF GENERATOR SERVICE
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

  Logger.log("==================================================");
  Logger.log("🔥 OTORISASI HAK AKSES BERHASIL DIVERIFIKASI! 🔥");
  Logger.log("📧 SEMUA EMAIL AKAN DIKIRIM ATAS NAMA: " + emailEksekutor);
  Logger.log("==================================================");

  return "BERHASIL DI-OTORISASI OLEH: " + emailEksekutor;
}

function cekKesiapanAplikasiPublik() {
  Logger.log("=== MEMULAI DIAGNOSA KESIAPAN AKSES PUBLIK ===");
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

  Logger.log("\n--- HASIL DIAGNOSA KESIAPAN ---");
  laporan.forEach(function(item) { Logger.log(item); });
  Logger.log("==================================================");

  return laporan.join("\n");
}