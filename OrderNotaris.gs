// ==========================================
// FILE: OrderNotaris.gs (UPGRADED)
// FITUR:
// 1. Pilihan Output Dokumen: Keduanya (SPPK & SRTO), SPPK Saja, atau SRTO Saja
// 2. Opsi Otomatis Register ke Google Sheets (Centang / Non-Register Draft)
// 3. Safe Sequential Row & Agenda Finder (Tidak Tertipu Rumus Kosong di Kolom G)
// 4. Preview / Review Nomor Surat Otomatis Berurutan Sebelum Simpan
// 5. Proteksi Rumus Kolom G pada Sheet "ADVIS SPPK PK ORDER"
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
    hasil = terbilangAngka(Math.floor(bilangan / 1000000000)) + " Miliar" + terbilangAngka(Math.floor(bilangan % 1000000000));
  }
  return hasil.replace(/\s+/g, " ").trim();
}

function terbilangRupiah(nominal) {
  if (!nominal || isNaN(nominal) || nominal === 0) return "Nol Rupiah";
  return (terbilangAngka(nominal) + " Rupiah").replace(/\s+/g, " ").trim();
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

function normalizeOpsiDokumen(opsi) {
  var v = (opsi || "BOTH").toString().trim().toUpperCase();
  if (v === "SPPK_ONLY" || v === "SPPK") return "SPPK_ONLY";
  if (v === "SRTO_ONLY" || v === "SRTO" || v === "ORDER_ONLY") return "SRTO_ONLY";
  return "BOTH";
}

function parseAgendaNumberSafe(val) {
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number" && isFinite(val)) return Math.floor(val);
  var digits = val.toString().replace(/[^\d]/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

/**
 * Mencari baris data terakhir yang benar-benar terisi (cek Kolom A, B, C, E, F)
 * agar tidak tertipu oleh baris kosong yang sudah memiliki rumus template di Kolom G
 * (misal: "065//BTM/ALK/" atau "0-62//BTM/ALK/").
 */
function findNextRegisterRowAndAgenda(sheet) {
  var lastRowSheet = sheet.getLastRow();
  if (lastRowSheet < 2) {
    return {
      targetRow: 2,
      lastAgendaNum: 0,
      lastEntry: null
    };
  }

  var numRows = lastRowSheet - 1;
  var values = sheet.getRange(2, 1, numRows, 7).getValues();
  var displays = sheet.getRange(2, 1, numRows, 7).getDisplayValues();

  var lastFilledIdx = -1;
  var maxAgendaNum = 0;
  var lastEntry = null;

  for (var i = 0; i < numRows; i++) {
    var colA = values[i][0]; // Tanggal
    var colB = values[i][1]; // Notaris
    var colC = values[i][2]; // Jenis Surat
    var colE = values[i][4]; // Nama Debitur
    var colF = values[i][5]; // Nomor Agenda

    var hasData = (
      (colA !== "" && colA !== null) ||
      (colB !== "" && colB !== null && colB.toString().trim() !== "") ||
      (colC !== "" && colC !== null && colC.toString().trim() !== "") ||
      (colE !== "" && colE !== null && colE.toString().trim() !== "") ||
      (colF !== "" && colF !== null && colF.toString().trim() !== "")
    );

    if (hasData) {
      lastFilledIdx = i;
      var agNum = parseAgendaNumberSafe(colF);
      if (agNum > maxAgendaNum) {
        maxAgendaNum = agNum;
      }
      lastEntry = {
        row: i + 2,
        tanggal: (displays[i][0] || "-").toString().trim(),
        notaris: (displays[i][1] || "-").toString().trim(),
        jenis: (displays[i][2] || "-").toString().trim(),
        skim: (displays[i][3] || "-").toString().trim(),
        debitur: (displays[i][4] || "-").toString().trim(),
        agenda: agNum || (displays[i][5] || "-").toString().trim(),
        noSurat: (displays[i][6] || "-").toString().trim()
      };
    }
  }

  var targetRow = lastFilledIdx === -1 ? 2 : (lastFilledIdx + 3);
  return {
    targetRow: targetRow,
    lastAgendaNum: maxAgendaNum,
    lastEntry: lastEntry
  };
}

function buildPlannedRegisterItems(info, opsiDokumen) {
  var opsi = normalizeOpsiDokumen(opsiDokumen);
  var nextAg = (info.lastAgendaNum || 0) + 1;
  var curRow = info.targetRow;
  var items = [];

  if (opsi === "BOTH" || opsi === "SPPK_ONLY") {
    items.push({
      jenis: "SPPK",
      label: "Surat Penawaran Putusan Kredit (SPPK)",
      agenda: nextAg,
      row: curRow,
      noSurat: "065/" + nextAg + "/BTM/ALK/SPPK"
    });
    nextAg++;
    curRow++;
  }

  if (opsi === "BOTH" || opsi === "SRTO_ONLY") {
    items.push({
      jenis: "SRTO",
      label: "Surat Order Notaris / PPAT (SRTO)",
      agenda: nextAg,
      row: curRow,
      noSurat: "065/" + nextAg + "/BTM/ALK/SRTO"
    });
    nextAg++;
    curRow++;
  }

  return items;
}

/**
 * Dipanggil dari frontend untuk menampilkan REVIEW nomor urut otomatis sebelum menulis ke Sheet.
 */
function previewNomorRegisterBerikutnya(opsiDokumen) {
  try {
    var opsi = normalizeOpsiDokumen(opsiDokumen);
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET_REGISTER);
    var sheet = ss.getSheetByName(SHEET_REGISTER_NAME);
    if (!sheet) {
      return { success: false, pesan: "Sheet '" + SHEET_REGISTER_NAME + "' tidak ditemukan!" };
    }

    var info = findNextRegisterRowAndAgenda(sheet);
    var planned = buildPlannedRegisterItems(info, opsi);

    return {
      success: true,
      sheetName: SHEET_REGISTER_NAME,
      opsiDokumen: opsi,
      targetRow: info.targetRow,
      lastAgendaNum: info.lastAgendaNum,
      lastEntry: info.lastEntry,
      items: planned
    };
  } catch (err) {
    return { success: false, pesan: "Gagal membaca nomor urut terakhir: " + err.toString() };
  }
}

function processRegisterSuratSpkOrder(payload, opsiDokumen) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var opsi = normalizeOpsiDokumen(opsiDokumen);
    var ss = SpreadsheetApp.openById(ID_SPREADSHEET_REGISTER);
    var sheet = ss.getSheetByName(SHEET_REGISTER_NAME);
    if (!sheet) return { success: false, pesan: "Sheet '" + SHEET_REGISTER_NAME + "' tidak ditemukan!" };

    var info = findNextRegisterRowAndAgenda(sheet);
    var planned = buildPlannedRegisterItems(info, opsi);
    var tglHariIni = new Date();

    var result = {
      success: true,
      targetRow: info.targetRow,
      opsiDokumen: opsi,
      agendaSppk: null,
      agendaSrto: null,
      noSuratSppk: "",
      noSuratSrto: "",
      registeredItems: []
    };

    for (var i = 0; i < planned.length; i++) {
      var p = planned[i];
      var notarisCol = (p.jenis === "SRTO") ? (payload.notarisTarget || "-") : "";

      // Tulis HANYA Kolom A s.d. F agar rumus Kolom G tidak tertimpa
      var rowValuesAF = [
        tglHariIni,
        notarisCol,
        p.jenis,
        payload.skimKredit || "-",
        payload.namaDebitur || "-",
        p.agenda
      ];
      sheet.getRange(p.row, 1, 1, 6).setValues([rowValuesAF]);
      sheet.getRange(p.row, 1).setNumberFormat("MM/dd/yyyy");

      // Cek apakah Kolom G sudah memiliki rumus otomatis; jika kosong baru isi manual
      var cellG = sheet.getRange(p.row, 7);
      var formulaG = cellG.getFormula();
      if (!formulaG) {
        cellG.setValue(p.noSurat);
      }

      SpreadsheetApp.flush();
      var displayNoSurat = (cellG.getDisplayValue() || "").toString().trim();
      var finalNoSurat = (displayNoSurat && displayNoSurat.indexOf("//") === -1) ? displayNoSurat : p.noSurat;

      if (p.jenis === "SPPK") {
        result.agendaSppk = p.agenda;
        result.noSuratSppk = finalNoSurat;
      } else if (p.jenis === "SRTO") {
        result.agendaSrto = p.agenda;
        result.noSuratSrto = finalNoSurat;
      }

      result.registeredItems.push({
        jenis: p.jenis,
        row: p.row,
        agenda: p.agenda,
        noSurat: finalNoSurat,
        usedSheetFormula: !!formulaG
      });
    }

    return result;
  } catch (err) {
    return { success: false, pesan: "Gagal Register Surat: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function generateOrderNotarisAndSppk(payload) {
  try {
    var opsi = normalizeOpsiDokumen(payload.opsiDokumen);
    var autoRegister = (payload.autoRegister !== false && payload.autoRegister !== "false");

    var noSuratSppk = "DRAFT (NON-REGISTER)";
    var noSuratSrto = "DRAFT (NON-REGISTER)";
    var agendaSppk = null;
    var agendaSrto = null;
    var targetRow = null;
    var registeredItems = [];

    if (autoRegister) {
      var regResult = processRegisterSuratSpkOrder(payload, opsi);
      if (!regResult.success) return regResult;
      noSuratSppk = regResult.noSuratSppk || noSuratSppk;
      noSuratSrto = regResult.noSuratSrto || noSuratSrto;
      agendaSppk = regResult.agendaSppk;
      agendaSrto = regResult.agendaSrto;
      targetRow = regResult.targetRow;
      registeredItems = regResult.registeredItems || [];
    }

    var docxSppkRes = null;
    var docxSrtoRes = null;

    if (opsi === "BOTH" || opsi === "SPPK_ONLY") {
      docxSppkRes = buildDocxSppk(payload, noSuratSppk, autoRegister);
    }
    if (opsi === "BOTH" || opsi === "SRTO_ONLY") {
      docxSrtoRes = buildDocxSrto(payload, noSuratSrto, autoRegister);
    }

    var pesanSukses = autoRegister
      ? "Registrasi otomatis & pembuatan dokumen Word (.docx) berhasil!"
      : "Dokumen Word (.docx) draft berhasil dibuat tanpa mencatat register ke Sheets.";

    return {
      success: true,
      pesan: pesanSukses,
      opsiDokumen: opsi,
      autoRegister: autoRegister,
      targetRow: targetRow,
      noSuratSppk: (opsi === "BOTH" || opsi === "SPPK_ONLY") ? noSuratSppk : "",
      noSuratSrto: (opsi === "BOTH" || opsi === "SRTO_ONLY") ? noSuratSrto : "",
      agendaSppk: agendaSppk,
      agendaSrto: agendaSrto,
      registeredItems: registeredItems,
      docxSppk: docxSppkRes,
      docxSrto: docxSrtoRes
    };
  } catch (err) {
    return { success: false, pesan: "Error Server: " + err.toString() };
  }
}

function buildDocxSppk(payload, noSuratSppk, isRegistered) {
  var prefix = isRegistered ? "SPPK - " : "DRAFT SPPK - ";
  var docName = prefix + (payload.namaDebitur || "Debitur");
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

function buildDocxSrto(payload, noSuratSrto, isRegistered) {
  var prefix = isRegistered ? "Order Notaris - " : "DRAFT Order Notaris - ";
  var docName = prefix + (payload.namaDebitur || "Debitur");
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
