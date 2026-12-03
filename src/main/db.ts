import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { app, safeStorage } from "electron";

let db: Database.Database | null = null;

export function initDatabase(): void {
  try {
    const dbPath = path.join(app.getPath("userData"), "history.db");
    console.log("Initializing database at:", dbPath);
    db = new Database(dbPath);
    
    // Create history table if not exists
    db.exec(`
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        screenshot_path TEXT,
        task_type TEXT,
        prompt TEXT,
        response TEXT,
        created_at TEXT
      )
    `);

    // Create settings table if not exists
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at TEXT
      )
    `);
    console.log("Database tables initialized.");
  } catch (err) {
    console.error("Failed to initialize database:", err);
  }
}

const FALLBACK_SECRET = "screen-genie-secure-key-2026";

export function encryptApiKey(plainText: string): string {
  if (!plainText) return "";
  if (plainText.startsWith("enc_ss:") || plainText.startsWith("enc_fb:")) {
    return plainText;
  }
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const buffer = safeStorage.encryptString(plainText);
      return `enc_ss:${buffer.toString("base64")}`;
    }
  } catch (err) {
    console.error("safeStorage encrypt failed, falling back to crypto:", err);
  }
  try {
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(FALLBACK_SECRET, "salt", 32);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    let encrypted = cipher.update(plainText, "utf8", "hex");
    encrypted += cipher.final("hex");
    const authTag = cipher.getAuthTag().toString("hex");
    return `enc_fb:${iv.toString("hex")}:${authTag}:${encrypted}`;
  } catch (err) {
    console.error("Fallback encrypt failed:", err);
    return plainText;
  }
}

export function decryptApiKey(cipherText: string): string {
  if (!cipherText) return "";
  if (cipherText.startsWith("enc_ss:")) {
    try {
      const base64Str = cipherText.slice(7);
      const buffer = Buffer.from(base64Str, "base64");
      return safeStorage.decryptString(buffer);
    } catch (err) {
      console.error("safeStorage decrypt failed:", err);
      return "";
    }
  }
  if (cipherText.startsWith("enc_fb:")) {
    try {
      const parts = cipherText.split(":");
      if (parts.length === 4) {
        const iv = Buffer.from(parts[1], "hex");
        const authTag = Buffer.from(parts[2], "hex");
        const encrypted = parts[3];
        const key = crypto.scryptSync(FALLBACK_SECRET, "salt", 32);
        const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
        decipher.setAuthTag(authTag);
        let decrypted = decipher.update(encrypted, "hex", "utf8");
        decrypted += decipher.final("utf8");
        return decrypted;
      }
    } catch (err) {
      console.error("Fallback decrypt failed:", err);
      return "";
    }
  }
  return cipherText;
}

export function saveSettingsToDb(config: any): boolean {
  try {
    if (!db) initDatabase();
    if (!db) throw new Error("Database not initialized");

    const configCopy = JSON.parse(JSON.stringify(config));

    if (configCopy.openRouterApiKey) {
      configCopy.openRouterApiKey = encryptApiKey(configCopy.openRouterApiKey);
    }

    if (Array.isArray(configCopy.providers)) {
      for (const provider of configCopy.providers) {
        if (provider.apiKey) {
          provider.apiKey = encryptApiKey(provider.apiKey);
        }
      }
    }

    const stmt = db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES ('ai_config', ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `);
    stmt.run(JSON.stringify(configCopy), new Date().toISOString());
    return true;
  } catch (err) {
    console.error("Failed to save settings to database:", err);
    return false;
  }
}

export function getSettingsFromDb(): any | null {
  try {
    if (!db) initDatabase();
    if (!db) return null;

    const stmt = db.prepare("SELECT value FROM settings WHERE key = 'ai_config'");
    const row = stmt.get() as { value: string } | undefined;
    if (!row || !row.value) return null;

    const config = JSON.parse(row.value);

    if (config.openRouterApiKey) {
      config.openRouterApiKey = decryptApiKey(config.openRouterApiKey);
    }

    if (Array.isArray(config.providers)) {
      for (const provider of config.providers) {
        if (provider.apiKey) {
          provider.apiKey = decryptApiKey(provider.apiKey);
        }
      }
    }

    return config;
  } catch (err) {
    console.error("Failed to get settings from database:", err);
    return null;
  }
}

export function saveHistoryEntry(
  screenshotPath: string,
  taskType: string,
  prompt: string,
  response: string
): void {
  try {
    if (!db) initDatabase();
    if (!db) throw new Error("Database not initialized");

    const stmt = db.prepare(`
      INSERT INTO history (screenshot_path, task_type, prompt, response, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(screenshotPath, taskType, prompt, response, new Date().toISOString());
  } catch (err) {
    console.error("Failed to save history entry:", err);
  }
}

export function getHistoryEntries(): any[] {
  try {
    if (!db) initDatabase();
    if (!db) return [];

    const stmt = db.prepare("SELECT * FROM history ORDER BY id DESC");
    return stmt.all();
  } catch (err) {
    console.error("Failed to get history entries:", err);
    return [];
  }
}

export function deleteHistoryEntry(id: number): boolean {
  try {
    if (!db) initDatabase();
    if (!db) return false;

    // First retrieve the record to delete its screenshot file from disk
    const getStmt = db.prepare("SELECT screenshot_path FROM history WHERE id = ?");
    const record = getStmt.get(id) as { screenshot_path: string } | undefined;
    if (record && record.screenshot_path) {
      try {
        if (fs.existsSync(record.screenshot_path)) {
          fs.unlinkSync(record.screenshot_path);
        }
      } catch (fileErr) {
        console.error("Failed to delete screenshot file:", fileErr);
      }
    }

    const stmt = db.prepare("DELETE FROM history WHERE id = ?");
    const result = stmt.run(id);
    return result.changes > 0;
  } catch (err) {
    console.error("Failed to delete history entry:", err);
    return false;
  }
}

export function clearAllHistory(): boolean {
  try {
    if (!db) initDatabase();
    if (!db) return false;

    // Retrieve all records to delete their screenshots
    const entries = getHistoryEntries();
    for (const entry of entries) {
      if (entry.screenshot_path) {
        try {
          if (fs.existsSync(entry.screenshot_path)) {
            fs.unlinkSync(entry.screenshot_path);
          }
        } catch (fileErr) {
          console.error("Failed to delete screenshot file during clear:", fileErr);
        }
      }
    }

    db.exec("DELETE FROM history");
    return true;
  } catch (err) {
    console.error("Failed to clear all history:", err);
    return false;
  }
}

