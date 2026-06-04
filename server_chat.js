const PORT = process.env.PORT || 3000;
const express = require("express");
const bcrypt = require("bcrypt");
const db = require("./database/database");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
app.use(express.json());
app.use(express.static("public"));

const sessions = {};

// HTTP server + Socket.IO
const server = http.createServer(app);
const io = new Server(server);

// =======================
// SOCKET.IO
// =======================
io.on("connection", (socket) => {
    console.log("Nowy użytkownik połączony:", socket.id);

    socket.on("disconnect", () => {
        console.log("Użytkownik rozłączony:", socket.id);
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
        const hashedPassword = await bcrypt.hash(password, 10);

        db.run(
            "INSERT INTO users (username, password_hash) VALUES (?, ?)",
            [username, hashedPassword],
            function (err) {
                if (err) {
                    return res.status(400).json({ error: err.message });
                }

                res.json({
                    message: "Użytkownik utworzony",
                    id: this.lastID
                });
            }
        );

    } catch (err) {
        res.status(500).json({ error: "Błąd serwera" });
    }
});

// =======================
// LOGIN
// =======================
app.post("/login", (req, res) => {
    const { username, password } = req.body;

    db.get(
        "SELECT * FROM users WHERE username = ?",
        [username],
        async (err, user) => {

            if (err) return res.status(500).json({ error: err.message });
            if (!user) return res.status(400).json({ error: "Brak usera" });

            const ok = await bcrypt.compare(password, user.password_hash);
            if (!ok) return res.status(400).json({ error: "Złe hasło" });

            const token = Math.random().toString(36).substring(2);

            sessions[token] = {
                userId: user.id,
                username: user.username
            };

            res.json({
                token,
                username: user.username
            });
        }
    );
});

// =======================
// GET MESSAGES (HISTORIA)
// =======================
app.get("/messages", (req, res) => {
    db.all(
        `
        SELECT messages.id,
               messages.content,
               messages.created_at,
               users.username AS sender_name
        FROM messages
        JOIN users ON users.id = messages.sender_id
        ORDER BY messages.id ASC
        `,
        [],
        (err, rows) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }

            res.json(rows);
        }
    );
});

// =======================
// POST MESSAGE (CZAT)
// =======================
app.post("/messages", (req, res) => {
    const { token, content } = req.body;

    const session = sessions[token];
    if (!session) {
        return res.status(401).json({ error: "Brak logowania" });
    }

    db.run(
        "INSERT INTO messages (sender_id, content) VALUES (?, ?)",
        [session.userId, content],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });

            const message = {
                id: this.lastID,
                sender_name: session.username,
                content,
                created_at: new Date().toISOString()
            };

            io.emit("message", message);

            res.json(message);
        }
    );
});

// =======================
// START SERVER
// =======================
server.listen(PORT, () => {
    console.log("Serwer działa na " + PORT);
});