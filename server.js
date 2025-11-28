const express = require("express");
const path = require("path");

const app = express();
const PORT = 3001;

// Bật Cross-Origin Isolation
app.use((req, res, next) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  next();
});

// Serve static files
app.use(express.static(path.join(__dirname, "public")));

app.listen(PORT, () => {
  console.log(`Server chạy tại http://localhost:${PORT}`);
});
