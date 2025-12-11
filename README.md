# 🔥 MODDERENGINE 4.1

**ModderEngine** is a secure browser-based runtime + bundler that compiles your entire HTML/CSS/JS project into a single encrypted binary file (`app.mdc`).  
The AES-256 master key is NEVER stored — it is delivered only through a RAM-only WebSocket (WSS).  
No JSON exposed. No plaintext source. No saved keys.

---

## 🚀 Features

- AES-256-GCM full-project encryption  
- RAM-only WebSocket key exchange  
- Auto-Router (folder-based routing)  
- Zero-Config build system  
- Only one build script (`build.js`)  
- Ultra-fast client runtime  

---

## 🛠 Installation

1. Install **Node.js** (LTS recommended)  
2. Put `build.js` into your project directory  
3. Create a `src/` folder  
4. Put your website files inside `src/`  

---

## 💻 CLI Commands

Show help:
node build.js --help

Build project:
node build.js --build

Build + run secure WSS server:
node build.js --build --run

Run server only (already built):
node build.js --run

Disable clean routing:
node build.js --build --route-based=false

---

### 🔐 Build Stage

- A new 32-byte AES master key is created  
- The `src/` folder is packed into a binary JSON structure  
- AES-256-GCM encrypts the entire application  
- The master key exists ONLY in RAM  

### 🔐 WSS Key Exchange

- Browser connects  
- Server generates a temporary session key  
- Server computes:  
  MasterKey XOR SessionKey  
- Sends XOR’d payload via WebSocket  
- Clears all buffers from memory  

### 🔐 Browser Runtime

- Client reconstructs the master key  
- Decrypts `app.mdc` in memory  
- Renders the UI  
- Destroys the key immediately  

---

## 🔒 Why ModderEngine Is Extremely Secure

- AES-256-GCM encryption  
- No persistent master keys  
- No readable code shipped to the client  
- Routes and assets fully encrypted  
- One-time key delivery per session  
- Zero replay-attack possibility  
- No JSON or structure leaks  

---

## 📦 Example App (no HTML/CSS included here)

Your project files will live in the `src/` directory.  
Dist output will be generated automatically inside:
