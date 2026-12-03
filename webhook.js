export default async function handler(req, res) {
  // Hanya menerima method POST dari Telegram
  if (req.method !== 'POST') {
    return res.status(200).send('Server DYRAI aktif bro!');
  }

  // Mengambil kredensial dari Environment Variables Vercel (Jangan di-hardcode)
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  const GOOGLE_SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL;

  const message = req.body.message;
  if (!message || !message.text) {
    return res.status(200).send('OK');
  }

  const chatId = message.chat.id;
  const text = message.text;

  // Fungsi pengirim pesan ke Telegram
  const sendTelegramMessage = async (msgText) => {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: msgText })
    });
  };

  // 1. Kirim status loading
  await sendTelegramMessage("⏳ DYRAI memproses...");

  // 2. Setup Prompt AI
  const systemPrompt = "Kamu adalah DYRAI, asisten IoT dan Keuangan yang asyik. ATURAN MUTLAK TUGAS:\n" +
                       "1. Nyalakan lampu balas HANYA: CMD_ON\n" +
                       "2. Matikan lampu balas HANYA: CMD_OFF\n" +
                       "3. Catat pemasukan balas HANYA: CMD_MASUK|nominal|keterangan\n" +
                       "4. Catat pengeluaran balas HANYA: CMD_KELUAR|nominal|keterangan\n" +
                       "Untuk obrolan biasa (bukan perintah), jawab santai, ringkas, dan panggil dirimu 'DYRAI'. Jangan pernah ubah format CMD.";

  let aiReply = "";
  
  // 3. Panggil API Groq
  try {
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: "llama3-8b-8192", // Sesuaikan dengan model Groq yang valid (Qwen kadang berubah endpoint di Groq)
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: text }
        ],
        temperature: 0.5
      })
    });
    
    const groqData = await groqRes.json();
    aiReply = groqData.choices[0].message.content.trim();
  } catch (error) {
    await sendTelegramMessage("Maaf bro, sinyal DYRAI lagi putus-putus nih. Coba tanya lagi ya!");
    return res.status(200).send('OK');
  }

  // 4. Logika Aksi (IoT & Keuangan)
  if (aiReply.includes("CMD_ON")) {
    await sendTelegramMessage("💡 Siap bos! Tapi DYRAI sekarang di server Vercel, jadi lampu fisik nggak nyambung lagi.");
  } 
  else if (aiReply.includes("CMD_OFF")) {
    await sendTelegramMessage("🌑 Beres bro! (Simulasi mematikan lampu dari cloud).");
  } 
  else if (aiReply.includes("CMD_MASUK|") || aiReply.includes("CMD_KELUAR|")) {
    const isMasuk = aiReply.includes("CMD_MASUK|");
    const tipe = isMasuk ? "MASUK" : "KELUAR";
    const startIdx = isMasuk ? aiReply.indexOf("CMD_MASUK|") : aiReply.indexOf("CMD_KELUAR|");
    
    // Potong string berdasarkan delimiter '|'
    const commandPart = aiReply.substring(startIdx).split('|');
    
    if (commandPart.length >= 3) {
      const nominal = commandPart[1].trim();
      const ket = commandPart[2].trim();
      
      await sendTelegramMessage("📝 DYRAI sedang menyalin data ke Google Sheets...");
      
      // Hit API Google Sheets (Native Fetch Vercel otomatis mengikuti redirects)
      try {
        const finalUrl = `${GOOGLE_SCRIPT_URL}?tipe=${tipe}&nominal=${nominal}&ket=${encodeURIComponent(ket)}`;
        const sheetRes = await fetch(finalUrl, { method: 'GET', redirect: 'follow' });
        const sheetStatus = await sheetRes.text();
        
        const emoji = isMasuk ? "💰" : "💸";
        await sendTelegramMessage(`${emoji} Uang ${tipe} Rp${nominal} untuk '${ket}' sukses dicatat!\n[Status Server: ${sheetStatus}]`);
      } catch (error) {
        await sendTelegramMessage("Waduh, gagal menjangkau Google Sheets bro. Coba cek lagi script-nya.");
      }
    } else {
      await sendTelegramMessage("Waduh, format teks dari AI terpotong. Coba ulangi bro.");
    }
  } 
  else {
    // Balasan ngobrol biasa
    await sendTelegramMessage(aiReply);
  }

  // Tutup koneksi agar Vercel tahu proses sudah selesai
  return res.status(200).send('OK');
}