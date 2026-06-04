const express = require("express");
const bcrypt = require("bcrypt");
const db = require("./database/database");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
app.use(express.json());
app.use(express.static("public"));

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: "*"
    }
});

// =======================
// PROSTE SESJE (TOKENY)
// =======================
const sessions = {};

// =======================
// SOCKET.IO
// =======================
io.on("connection", (socket) => {
    console.log("Nowy użytkownik:", socket.id);

    socket.on("disconnect", () => {
        console.log("Rozłączono:", socket.id);
    });
});

// =======================
// ROOT
// =======================
app.get("/", (req, res) => {
    res.send("Serwer działa");
});

// =======================
// REGISTER
// =======================
app.post("/register", async (req, res) => {
    const { username, password } = req.body;

    try {
        const hash = await bcrypt.hash(password, 10);

        db.prepare(
            "INSERT INTO users (username, password_hash) VALUES (?, ?)"
        ).run(username, hash);

        res.json({ message: "Utworzono użytkownika" });

    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// =======================
// LOGIN
// =======================
app.post("/login", async (req, res) => {
    const { username, password } = req.body;

    const user = db.prepare(
        "SELECT * FROM users WHERE username = ?"
    ).get(username);

    if (!user) {
        return res.status(400).json({ error: "Nie ma takiego usera" });
    }

    const ok = await bcrypt.compare(password, user.password_hash);

    if (!ok) {
        return res.status(400).json({ error: "Złe hasło" });
    }

    const token = Math.random().toString(36).substring(2);

    sessions[token] = {
        userId: user.id,
        username: user.username
    };

    res.json({
        token,
        username: user.username
    });
});

// =======================
// GET MESSAGES
// =======================
app.get("/messages", (req, res) => {

    const rows = db.prepare(`
        SELECT messages.id,
               messages.content,
               messages.created_at,
               users.username AS sender_name
        FROM messages
        JOIN users ON users.id = messages.sender_id
        ORDER BY messages.id ASC
    `).all();

    res.json(rows);
});

// =======================
// SEND MESSAGE
// =======================
app.post("/messages", (req, res) => {
    const { token, content } = req.body;

    const session = sessions[token];

    if (!session) {
        return res.status(401).json({ error: "Brak autoryzacji" });
    }

    db.prepare(
        "INSERT INTO messages (sender_id, content) VALUES (?, ?)"
    ).run(session.userId, content);

    const message = {
        sender_name: session.username,
        content,
        created_at: new Date().toISOString()
    };

    io.emit("message", message);

    res.json(message);
});

// =======================
// START SERVER (RENDER FIX)
// =======================
const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log("Serwer działa na porcie " + PORT);
});