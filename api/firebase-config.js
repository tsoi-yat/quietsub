// Vercel Serverless Function：安全提供前端連線 Firebase 所需的環境變數設定
// 這樣 GitHub 公開倉庫內完全不需要寫死任何金鑰。

export default function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const config = {
    apiKey: process.env.FIREBASE_API_KEY || "",
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || "",
    databaseURL: process.env.FIREBASE_DATABASE_URL || "",
    projectId: process.env.FIREBASE_PROJECT_ID || "",
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "",
    appId: process.env.FIREBASE_APP_ID || ""
  };

  const configured = Boolean(config.apiKey && config.databaseURL && config.projectId);

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ configured, config });
}
