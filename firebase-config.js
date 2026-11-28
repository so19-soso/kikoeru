// Firebaseコンソール > プロジェクトの設定 > マイアプリ(Web) の値に置き換えてください
export const firebaseConfig = {
  apiKey: "AIzaSyA9bHFi3UMfPN2FZS8KB1GREd02kazC8LU",
  authDomain: "kikoeru-app.firebaseapp.com",
  projectId: "kikoeru-app",
  appId: "1:16199189611:web:f7ad7c5ceead7a303d9d2e"
};
// 直接つながらない回線用にTURNを追加すると接続率が上がります
export const iceServers = [
  { urls: "stun:stun.l.google.com:19302" }
  // { urls: "turn:YOUR_TURN_HOST:3478", username: "user", credential: "pass" }
];
