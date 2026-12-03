export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).send('Server DYRAI aktif bro!');
  }

  const BOT_TOKEN = process.env.BOT_TOKEN;
  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  const GOOGLE_SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL;

  const message = req.body.message;
  if (!message) return res.status(200).send('OK');

  const chatId = message.chat.id;
  
  // Ambil teks atau caption jika ada foto
  const text = message.text || message.caption || "Tolong jelaskan apa yang ada di gambar ini.";

  const sendTelegramMessage = async (msgText) => {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: msgText })
    });
  };

  await sendTelegramMessage("⏳ DYRAI sedang memproses...");

  // LOGIKA MENGAMBIL GAMBAR DARI TELEGRAM
  let imageUrl = null;
  if (message.photo && message.photo.length > 0) {
    // Ambil foto dengan resolusi paling tinggi (array terakhir)
    const photo = message.photo[message.photo.length - 1];
    try {
      const fileRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${photo.file_id}`);
      const fileData = await fileRes.json();
      if (fileData.ok) {
        imageUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${fileData.result.file_path}`;
      }
    } catch (e) {
      await sendTelegramMessage("Waduh, DYRAI gagal mengunduh foto dari Telegram.");
    }
  }

  // ATURAN PROMPT
  const systemPrompt = "Kamu adalah DYRAI, asisten IoT dan Keuangan yang asyik. Pembuatmu adalah Muhammad Adjy Jaya Syaputra. ATURAN MUTLAK TUGAS:\n" +
                       "1. Nyalakan lampu balas HANYA: CMD_ON\n" +
                       "2. Matikan lampu balas HANYA: CMD_OFF\n" +
                       "3. Catat pemasukan balas HANYA: CMD_MASUK|nominal|keterangan\n" +
                       "4. Catat pengeluaran balas HANYA: CMD_KELUAR|nominal|keterangan\n" +
                       "Untuk obrolan biasa atau menjawab pertanyaan tentang gambar, jawab santai, ringkas, dan panggil dirimu 'DYRAI'. Jangan pernah ubah format CMD.";

  // LOGIKA PEMILIHAN MODEL & FORMAT PESAN
  let userContent;
  let activeModel;

  if (imageUrl) {
    // Jika ada gambar, gunakan model Vision Groq dan format JSON khusus gambar
    activeModel = "qwen-vl-max"; // Qwen Vision Model
    userContent = [
      { type: "text", text: text },
      { type: "image_url", image_url: { url: imageUrl } }
    ];
  } else {
    // Jika hanya teks biasa
    activeModel = "qwen/qwen3.8-27b"; // Menggunakan Qwen yang super cepat
    userContent = text;
  }

  let aiReply = "";

  // MEMANGGIL API GROQ
  try {
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: activeModel,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent }
        ],
        temperature: 0.5
      })
    });
    
    const groqData = await groqRes.json();
    
    if (!groqRes.ok) {
       await sendTelegramMessage("Error API Groq: " + JSON.stringify(groqData));
       return res.status(200).send('OK');
    }

    aiReply = groqData.choices[0].message.content.trim();
  } catch (error) {
    await sendTelegramMessage("Error Server Code: " + error.message);
    return res.status(200).send('OK');
  }

  // LOGIKA AKSI IoT DAN KEUANGAN
  if (aiReply.includes("CMD_ON")) {
    await sendTelegramMessage("💡 Siap bos! Tapi lampu fisiknya lagi ga nyambung nih (Server Vercel).");
  } 
  else if (aiReply.includes("CMD_OFF")) {
    await sendTelegramMessage("🌑 Beres bro! (Simulasi mematikan lampu).");
  } 
  else if (aiReply.includes("CMD_MASUK|") || aiReply.includes("CMD_KELUAR|")) {
    const isMasuk = aiReply.includes("CMD_MASUK|");
    const tipe = isMasuk ? "MASUK" : "KELUAR";
    const startIdx = isMasuk ? aiReply.indexOf("CMD_MASUK|") : aiReply.indexOf("CMD_KELUAR|");
    
    const commandPart = aiReply.substring(startIdx).split('|');
    
    if (commandPart.length >= 3) {
      const nominal = commandPart[1].trim();
      const ket = commandPart[2].trim();
      
      await sendTelegramMessage("📝 DYRAI sedang menyalin data ke Sheets...");
      
      try {
        const finalUrl = `${GOOGLE_SCRIPT_URL}?tipe=${tipe}&nominal=${nominal}&ket=${encodeURIComponent(ket)}`;
        const sheetRes = await fetch(finalUrl, { method: 'GET', redirect: 'follow' });
        const sheetStatus = await sheetRes.text();
        
        const emoji = isMasuk ? "💰" : "💸";
        await sendTelegramMessage(`${emoji} Uang ${tipe} Rp${nominal} untuk '${ket}' sukses dicatat!\n[Status Server: ${sheetStatus}]`);
      } catch (error) {
        await sendTelegramMessage("Waduh, gagal menjangkau Google Sheets bro.");
      }
    } else {
      await sendTelegramMessage("Waduh, format teks terpotong. Coba ulangi bro.");
    }
  } 
  else {
    // Balasan ngobrol / penjelasan gambar
    await sendTelegramMessage(aiReply);
  }

  return res.status(200).send('OK');
}
