// ==========================================
// FILE: HitungBiaya.gs
// BACKEND SIMULASI, TIERING & HITUNG BIAYA NOTARIS
// ==========================================

// Ambil Settingan Tarif Terupdate dari PropertiesService
function getTarifSettingsServer() {
  try {
    var props = PropertiesService.getScriptProperties();
    var savedTarif = props.getProperty("NOTARIS_TARIF_CONFIG_V3");
    if (savedTarif) {
      return { success: true, data: JSON.parse(savedTarif) };
    }
  } catch (e) {}

  // DEFAULT CONFIG TIERING & PERSENTASE BILA BELUM DISETTING
  var defaultConfig = {
    "DEVI ANANJI": {
      pkTiers: [
        { max: 500000000, type: "fixed", val: 500000 },
        { max: 1000000000, type: "percent", val: 0.3 },
        { max: 999999999999, type: "percent", val: 0.25 }
      ],
      aphtTiers: [
        { max: 100000000, type: "fixed", val: 550000 },
        { max: 200000000, type: "fixed", val: 750000 },
        { max: 300000000, type: "fixed", val: 1000000 },
        { max: 500000000, type: "fixed", val: 1500000 },
        { max: 999999999999, type: "percent", val: 0.5 }
      ],
      fidusiaTiers: [
        { max: 50000000, type: "fixed", val: 150000 },
        { max: 100000000, type: "fixed", val: 300000 },
        { max: 250000000, type: "fixed", val: 500000 },
        { max: 500000000, type: "fixed", val: 700000 },
        { max: 1000000000, type: "fixed", val: 1500000 },
        { max: 999999999999, type: "fixed", val: 2000000 }
      ],
      customFees: [
        { id: "skmht", nama: "SKMHT", type: "fixed", val: 300000 },
        { id: "roya", nama: "Roya", type: "fixed", val: 750000 },
        { id: "legalisasi", nama: "Legalisasi", type: "fixed", val: 200000 },
        { id: "cekSertifikat", nama: "Cek Sertifikat", type: "fixed", val: 250000 }
      ]
    },
    "DWIE PONNY S": {
      pkTiers: [
        { max: 100000000, type: "fixed", val: 500000 },
        { max: 250000000, type: "fixed", val: 1000000 },
        { max: 500000000, type: "fixed", val: 1500000 },
        { max: 1000000000, type: "fixed", val: 2500000 },
        { max: 999999999999, type: "percent", val: 0.3 }
      ],
      aphtTiers: [
        { max: 100000000, type: "fixed", val: 500000 },
        { max: 1000000000, type: "percent", val: 0.4 },
        { max: 999999999999, type: "percent", val: 0.3 }
      ],
      fidusiaTiers: [
        { max: 100000000, type: "fixed", val: 600000 },
        { max: 250000000, type: "fixed", val: 800000 },
        { max: 500000000, type: "fixed", val: 1000000 },
        { max: 1000000000, type: "fixed", val: 1600000 },
        { max: 2500000000, type: "fixed", val: 2300000 },
        { max: 999999999999, type: "fixed", val: 3200000 }
      ],
      customFees: [
        { id: "skmht", nama: "SKMHT", type: "fixed", val: 350000 },
        { id: "roya", nama: "Roya", type: "fixed", val: 500000 },
        { id: "legalisasi", nama: "Legalisasi", type: "fixed", val: 500000 },
        { id: "cekSertifikat", nama: "Cek Sertifikat", type: "fixed", val: 250000 }
      ]
    },
    "JULI CRISTIE": {
      pkTiers: [
        { max: 999999999999, type: "percent", val: 0.4 }
      ],
      aphtTiers: [
        { max: 1000000000, type: "percent", val: 0.4 },
        { max: 999999999999, type: "percent", val: 0.35 }
      ],
      fidusiaTiers: [
        { max: 250000000, type: "fixed", val: 750000 },
        { max: 500000000, type: "fixed", val: 1000000 },
        { max: 2500000000, type: "fixed", val: 2000000 },
        { max: 999999999999, type: "fixed", val: 4000000 }
      ],
      customFees: [
        { id: "skmht", nama: "SKMHT", type: "fixed", val: 450000 },
        { id: "roya", nama: "Roya", type: "fixed", val: 500000 },
        { id: "legalisasi", nama: "Legalisasi", type: "fixed", val: 350000 },
        { id: "cekSertifikat", nama: "Cek Sertifikat", type: "fixed", val: 200000 }
      ]
    }
  };
  return { success: true, data: defaultConfig };
}

// Simpan Settingan Tarif Baru
function simpanTarifSettingsServer(configData) {
  try {
    PropertiesService.getScriptProperties().setProperty("NOTARIS_TARIF_CONFIG_V3", JSON.stringify(configData));
    return { success: true, pesan: "Pengaturan Tarif Tiering & Biaya Tambahan Berhasil Disimpan!" };
  } catch (e) {
    return { success: false, pesan: "Gagal menyimpan tarif: " + e.toString() };
  }
}

// Helper Hitung Menurut Tiering
function hitungBiayaBerdasarkanTier(nominal, tierArray) {
  if (!nominal || nominal <= 0 || !tierArray || tierArray.length === 0) return 0;
  
  tierArray.sort(function(a, b) { return parseFloat(a.max) - parseFloat(b.max); });

  for (var i = 0; i < tierArray.length; i++) {
    var tier = tierArray[i];
    var maxVal = parseFloat(tier.max);
    if (nominal <= maxVal || i === tierArray.length - 1) {
      if (tier.type === "percent") {
        return nominal * (parseFloat(tier.val) / 100);
      } else {
        return parseFloat(tier.val);
      }
    }
  }
  return 0;
}

// Hitung Item Fixed Rate (Nominal / Persentase)
function hitungBiayaItemFixed(nominalDasar, itemConfig) {
  if (!itemConfig) return 0;
  if (itemConfig.type === "percent") {
    return (nominalDasar || 0) * (parseFloat(itemConfig.val) / 100);
  }
  return parseFloat(itemConfig.val) || 0;
}

// Main Function Kalkulasi Biaya Otomatis
function hitungBiayaNotarisOtomatis(params) {
  try {
    var notaris = params.notaris || "DEVI ANANJI";
    var plafon = parseFloat(params.plafon) || 0;
    var nilaiHt = parseFloat(params.nilaiHt) || 0;
    var nilaiFidusia = parseFloat(params.nilaiFidusia) || 0;
    
    var isPk = params.isPk === true;
    var isApht = params.isApht === true;
    var isFidusia = params.isFidusia === true;
    var selectedCustomFees = params.selectedCustomFees || {};

    // Load Tarif Settings
    var tarifRes = getTarifSettingsServer();
    var cfg = tarifRes.data[notaris] || {};

    var rincianDetails = [];
    var totalBiaya = 0;

    // 1. HITUNG PK BERDASARKAN TIER
    if (isPk && plafon > 0) {
      var bPk = hitungBiayaBerdasarkanTier(plafon, cfg.pkTiers || []);
      if (notaris === "JULI CRISTIE" && bPk < 750000) bPk = 750000;
      if (bPk > 0) {
        rincianDetails.push({ nama: "PK", nominal: bPk });
        totalBiaya += bPk;
      }
    }

    // 2. HITUNG APHT BERDASARKAN TIER
    if (isApht && nilaiHt > 0) {
      var bApht = hitungBiayaBerdasarkanTier(nilaiHt, cfg.aphtTiers || []);
      if (notaris === "JULI CRISTIE" && bApht < 800000 && nilaiHt <= 1000000000) bApht = 800000;
      if (bApht > 0) {
        rincianDetails.push({ nama: "APHT", nominal: bApht });
        totalBiaya += bApht;
      }
    }

    // 3. HITUNG FIDUSIA BERDASARKAN TIER
    if (isFidusia && nilaiFidusia > 0) {
      var bFid = hitungBiayaBerdasarkanTier(nilaiFidusia, cfg.fidusiaTiers || []);
      if (bFid > 0) {
        rincianDetails.push({ nama: "Fidusia", nominal: bFid });
        totalBiaya += bFid;
      }
    }

    // 4. BIAYA ITEM LAINNYA (FIXED RATE / % DINAMIS)
    var customFeeList = cfg.customFees || [];
    for (var i = 0; i < customFeeList.length; i++) {
      var item = customFeeList[i];
      var isChecked = selectedCustomFees[item.id] || 
                      (item.id === "skmht" && params.isSkmht) ||
                      (item.id === "roya" && params.isRoya) ||
                      (item.id === "legalisasi" && params.isLegalisasi) ||
                      (item.id === "cekSertifikat" && params.isCekSertifikat);

      if (isChecked) {
        var nominalItem = hitungBiayaItemFixed(plafon, item);
        if (nominalItem > 0) {
          rincianDetails.push({ nama: item.nama, nominal: nominalItem });
          totalBiaya += nominalItem;
        }
      }
    }

    return { 
      success: true, 
      data: {
        rincian: rincianDetails,
        totalBiaya: totalBiaya,
        customFeeList: customFeeList
      } 
    };
  } catch (e) {
    return { success: false, pesan: "Gagal hitung: " + e.toString() };
  }
}