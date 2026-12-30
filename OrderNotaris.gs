// ==========================================
// FILE: OrderNotaris.gs
// FITUR: REGISTER SURAT & GENERATOR WORD (.DOCX) SPPK / SRTO
// ==========================================

const ID_SPREADSHEET_REGISTER = "12L1XhS0RoEUlVCAfH5BPTdWkw3ZeNAfDLagKcWg4ALM";
const SHEET_REGISTER_NAME = "ADVIS SPPK PK ORDER";

function tesIzinDoc() {
  var doc = DocumentApp.create("Tes Otorisasi System");
  var docId = doc.getId();
  var exportUrl = "https://docs.google.com/document/d/" + docId + "/export?format=docx";
  UrlFetchApp.fetch(exportUrl, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }
  });
  DriveApp.getFileById(docId).setTrashed(true);
  Logger.log("✅ Semua Otorisasi (Docs, Drive, UrlFetchApp) Berhasil!");
}

function terbilangAngka(nominal) {
  var bilangan = Math.floor(Math.abs(nominal));
  var angka = ["", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"];
  var hasil = "";
  
  if (bilangan < 12) {
    hasil = " " + angka[bilangan];
  } else if (bilangan < 20) {
    hasil = terbilangAngka(bilangan - 10) + " Belas";
  } else if (bilangan < 100) {
    hasil = terbilangAngka(Math.floor(bilangan / 10)) + " Puluh" + terbilangAngka(bilangan % 10);
  } else if (bilangan < 200) {
    hasil = " Seratus" + terbilangAngka(bilangan - 100);
  } else if (bilangan < 1000) {
    hasil = terbilangAngka(Math.floor(bilangan / 100)) + " Ratus" + terbilangAngka(bilangan % 100);
  } else if (bilangan < 2000) {
    hasil = " Seribu" + terbilangAngka(bilangan - 1000);
  } else if (bilangan < 1000000) {
    hasil = terbilangAngka(Math.floor(bilangan / 1000)) + " Ribu" + terbilangAngka(bilangan % 1000);
  } else if (bilangan < 1000000000) {
    hasil = terbilangAngka(Math.floor(bilangan / 1000000)) + " Juta" + terbilangAngka(Math.floor(bilangan % 1000000));
  } else if (bilangan < 1000000000000) {
    hasil = terbilangAngka(Math.floor(bilangan / 1000000000)) + " Milyar" + terbilangAngka(Math.floor(bilangan % 1000000000));
  }
  return hasil.trim();
}

function terbilangRupiah(nominal) {
  if (!nominal || isNaN(nominal) || nominal === 0) return "Nol Rupiah";
  return (terbilangAngka(nominal) + " Rupiah").replace(/\s+/g, ' ');
}

function formatTanggalIndo(dateInput) {
  if (!dateInput) return "-";
  var d = new Date(dateInput);
  if (isNaN(d.getTime())) return dateInput.toString();
  var bulanIndo = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  return d.getDate() + " " + bulanIndo[d.getMonth()] + " " + d.getFullYear();
}

function formatRupiahGs(nominal) {
  var num = parseFloat(nominal) || 0;
  return "Rp " + num.toLocaleString("id-ID");
}

function processRegisterSuratSpkOrder(payload) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET_REGISTER);
    var sheet = ss.getSheetByName(SHEET_REGISTER_NAME);
    if (!sheet) return { success: false, pesan: "Sheet '" + SHEET_REGISTER_NAME + "' tidak ditemukan!" };

    var lastRow = sheet.getLastRow();
    var targetRow = Math.max(lastRow + 1, 2);

    // Ambil nomor agenda terakhir dari kolom F
    var lastAgendaNum = 0;
    if (lastRow >= 2) {
      var colFData = sheet.getRange(2, 6, lastRow - 1, 1).getValues();
      for (var k = colFData.length - 1; k >= 0; k--) {
        var numVal = colFData[k][0];
        if (numVal !== "" && numVal !== null && !isNaN(numVal)) {
          lastAgendaNum = parseInt(numVal, 10);
          break;
        }
      }
    }

    var agendaSppk = lastAgendaNum + 1;
    var agendaSrto = lastAgendaNum + 2;

    var noSuratSppk = "065/" + agendaSppk + "/BTM/ALK/SPPK";
    var noSuratSrto = "065/" + agendaSrto + "/BTM/ALK/SRTO";

    var tglHariIni = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy");

    var rowSppk = [
      tglHariIni,
      "", 
      "SPPK",
      payload.skimKredit || "-",
      payload.namaDebitur || "-",
      agendaSppk,
      noSuratSppk
    ];

    var rowSrto = [
      tglHariIni,
      payload.notarisTarget || "-",
      "SRTO",
      payload.skimKredit || "-",
      payload.namaDebitur || "-",
      agendaSrto,
      noSuratSrto
    ];

    sheet.getRange(targetRow, 1, 2, 7).setValues([rowSppk, rowSrto]);

    return {
      success: true,
      agendaSppk: agendaSppk,
      agendaSrto: agendaSrto,
      noSuratSppk: noSuratSppk,
      noSuratSrto: noSuratSrto,
      targetRow: targetRow
    };
  } catch (err) {
    return { success: false, pesan: "Gagal Register Surat: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function generateOrderNotarisAndSppk(payload) {
  try {
    var regResult = processRegisterSuratSpkOrder(payload);
    if (!regResult.success) return regResult;

    var docxSppkRes = buildDocxSppk(payload, regResult.noSuratSppk);
    var docxSrtoRes = buildDocxSrto(payload, regResult.noSuratSrto);

    return {
      success: true,
      pesan: "Registrasi & Pembuatan Dokumen Word Berhasil!",
      noSuratSppk: regResult.noSuratSppk,
      noSuratSrto: regResult.noSuratSrto,
      agendaSppk: regResult.agendaSppk,
      agendaSrto: regResult.agendaSrto,
      docxSppk: docxSppkRes,
      docxSrto: docxSrtoRes
    };
  } catch (err) {
    return { success: false, pesan: "Error Server: " + err.toString() };
  }
}

function buildDocxSppk(payload, noSuratSppk) {
  var docName = "SPPK - " + (payload.namaDebitur || "Debitur");
  var tempDoc = DocumentApp.create(docName);
  var body = tempDoc.getBody();

  body.setMarginTop(36).setMarginBottom(36).setMarginLeft(54).setMarginRight(54);

  var pTitle = body.appendParagraph("SURAT PENAWARAN PUTUSAN KREDIT (SPPK)");
  pTitle.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setBold(true).setFontSize(13);

  var pNo = body.appendParagraph("Nomor: " + noSuratSppk);
  pNo.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setFontSize(10).setItalic(true);

  body.appendParagraph("");
  body.appendParagraph("Batam, " + formatTanggalIndo(new Date())).setBold(true);
  body.appendParagraph("Kepada Yth,\nBapak/Ibu " + (payload.namaDebitur || "-") + "\n" + (payload.alamatDebitur || "-"));
  body.appendParagraph("\nPerihal: " + (payload.perihal || "Surat Penawaran Putusan Kredit (SPPK)")).setBold(true);
  body.appendParagraph("Menunjuk Surat Permohonan Kredit Bapak/Ibu tanggal " + formatTanggalIndo(payload.tglPermohonan) + ", dengan ini kami beritahukan bahwa permohonan kredit Anda telah disetujui dengan ketentuan sebagai berikut:");

  var strBiaya = "";
  if (payload.biayaList && payload.biayaList.length > 0) {
    payload.biayaList.forEach(function(b) {
      strBiaya += "  - " + (b.namaBiaya || "Biaya") + ": " + formatRupiahGs(b.nominal) + "\n";
    });
    strBiaya = strBiaya.trim();
  } else {
    strBiaya = "-";
  }

  var tableData = [
    ["1. Skim / Jenis Kredit", ": " + (payload.skimKredit || "-")],
    ["2. Plafond Kredit", ": " + formatRupiahGs(payload.plafondKredit) + " (" + terbilangRupiah(payload.plafondKredit) + ")"],
    ["3. Tujuan Penggunaan", ": " + (payload.tujuanKredit || "-")],
    ["4. Jangka Waktu", ": " + (payload.jangkaWaktuTahun || 0) + " Tahun / " + (payload.jangkaWaktuBulan || 0) + " Bulan"],
    ["5. Suku Bunga", ": Annuitas " + (payload.bungaAnnuitas || "-") + "% / Flat " + (payload.bungaFlat || "-") + "% p.a."],
    ["6. Status Pernikahan", ": " + (payload.statusPernikahan || "-") + (payload.namaPasangan ? " (Pasangan: " + payload.namaPasangan + ")" : "")],
    ["7. Biaya Realisasi", ":\n" + strBiaya]
  ];

  var table = body.appendTable(tableData);
  table.setBorderWidth(0);

  body.appendParagraph("\nDetail Agunan / Jaminan & Order Perikatan HT:").setBold(true);
  if (payload.agunanList && payload.agunanList.length > 0) {
    payload.agunanList.forEach(function(ag, idx) {
      var itemText = (idx + 1) + ". Sertipikat/NIB: " + (ag.noSertifikat || "-") + 
                     ", a.n. " + (ag.atasNama || "-") + 
                     ", Lokasi: " + (ag.lokasi || "-") + 
                     ", Luas: " + (ag.luas || "-") + " m2" +
                     "\n   -> Perikatan HT: " + (ag.orderPerikatan || "-") + 
                     " | Peringkat: " + (ag.peringkatHt || "I") + 
                     " | Nilai HT: " + formatRupiahGs(ag.nilaiHt);
      body.appendParagraph(itemText);
    });
  } else {
    body.appendParagraph("- Tidak ada rincian agunan khusus.");
  }

  body.appendParagraph("\nDemikian Surat Penawaran Putusan Kredit ini disampaikan untuk dipergunakan sebagaimana mestinya.");
  body.appendParagraph("\nPT. BANK BPD JATIM Tbk\nCABANG BATAM\n\n\n\n");

  var tableSig = body.appendTable([
    ["(" + (payload.namaPejabat1 || "Pemimpin Cabang") + ")", "(" + (payload.namaPejabat2 || "Penyelia Legal") + ")"],
    [payload.jabatanPejabat1 || "Pemimpin Cabang", payload.jabatanPejabat2 || "Penyelia Admin Kredit & Legal"]
  ]);
  tableSig.setBorderWidth(0);

  tempDoc.saveAndClose();
  var docId = tempDoc.getId();

  var exportUrl = "https://docs.google.com/document/d/" + docId + "/export?format=docx";
  var response = UrlFetchApp.fetch(exportUrl, {
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
    }
  });

  var blobDocx = response.getBlob().setName(docName + ".docx");
  var base64Str = Utilities.base64Encode(blobDocx.getBytes());

  DriveApp.getFileById(docId).setTrashed(true);

  return { base64: base64Str, filename: docName + ".docx" };
}

function buildDocxSrto(payload, noSuratSrto) {
  var docName = "Order Notaris - " + (payload.namaDebitur || "Debitur");
  var tempDoc = DocumentApp.create(docName);
  var body = tempDoc.getBody();

  body.setMarginTop(36).setMarginBottom(36).setMarginLeft(54).setMarginRight(54);

  var pTitle = body.appendParagraph("SURAT ORDER NOTARIS / PPAT");
  pTitle.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setBold(true).setFontSize(13);

  var pNo = body.appendParagraph("Nomor: " + noSuratSrto);
  pNo.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setFontSize(10).setItalic(true);

  body.appendParagraph("");
  body.appendParagraph("Batam, " + formatTanggalIndo(new Date())).setBold(true);
  body.appendParagraph("Kepada Yth,\n" + (payload.notarisTarget || "Notaris & PPAT") + "\n" + (payload.alamatNotaris || "-") + "\nDi " + (payload.kotaNotaris || "Batam"));
  body.appendParagraph("\nPerihal: Permohonan Pengurusan Dokumen & Akad Notariil").setBold(true);
  body.appendParagraph("Dengan hormat,\nDengan ini kami mengharapkan bantuan Saudara untuk menyelesaikan pekerjaan pembuatan akta dan pengurusan dokumen hukum atas nama debitur kami:");

  var tDeb = body.appendTable([
    ["Nama Debitur", ": " + (payload.namaDebitur || "-")],
    ["Alamat", ": " + (payload.alamatDebitur || "-")],
    ["Skim Kredit", ": " + (payload.skimKredit || "-")],
    ["Plafond Kredit", ": " + formatRupiahGs(payload.plafondKredit)]
  ]);
  tDeb.setBorderWidth(0);

  body.appendParagraph("\nRincian Pekerjaan Order Notaris:").setBold(true);
  if (payload.pekerjaanNotarisList && payload.pekerjaanNotarisList.length > 0) {
    payload.pekerjaanNotarisList.forEach(function(pek, idx) {
      body.appendParagraph((idx + 1) + ". " + pek);
    });
  } else {
    body.appendParagraph("- Tidak ada rincian pekerjaan khusus.");
  }

  body.appendParagraph("\nObyek Agunan & Order Perikatan HT:").setBold(true);
  if (payload.agunanList && payload.agunanList.length > 0) {
    payload.agunanList.forEach(function(ag, idx) {
      var itemText = (idx + 1) + ". Sertipikat/NIB: " + (ag.noSertifikat || "-") + 
                     ", a.n. " + (ag.atasNama || "-") + 
                     ", Lokasi: " + (ag.lokasi || "-") + 
                     ", Luas: " + (ag.luas || "-") + " m2" +
                     "\n   -> Perikatan HT: " + (ag.orderPerikatan || "-") + 
                     " | Peringkat: " + (ag.peringkatHt || "I") + 
                     " | Nilai HT: " + formatRupiahGs(ag.nilaiHt);
      body.appendParagraph(itemText);
    });
  } else {
    body.appendParagraph("- Tidak ada rincian agunan khusus.");
  }

  body.appendParagraph("\nDemikian Surat Order ini kami sampaikan. Atas kerjasamanya disampaikan terima kasih.");
  body.appendParagraph("\nPT. BANK BPD JATIM Tbk\nCABANG BATAM\n\n\n\n");

  var tableSig = body.appendTable([
    ["(" + (payload.namaPejabat1 || "Pemimpin Cabang") + ")", "(" + (payload.namaPejabat2 || "Penyelia Legal") + ")"],
    [payload.jabatanPejabat1 || "Pemimpin Cabang", payload.jabatanPejabat2 || "Penyelia Admin Kredit & Legal"]
  ]);
  tableSig.setBorderWidth(0);

  tempDoc.saveAndClose();
  var docId = tempDoc.getId();

  var exportUrl = "https://docs.google.com/document/d/" + docId + "/export?format=docx";
  var response = UrlFetchApp.fetch(exportUrl, {
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
    }
  });

  var blobDocx = response.getBlob().setName(docName + ".docx");
  var base64Str = Utilities.base64Encode(blobDocx.getBytes());

  DriveApp.getFileById(docId).setTrashed(true);

  return { base64: base64Str, filename: docName + ".docx" };
}