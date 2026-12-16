# Vastra Cloth House — Full-Stack Billing & Stock System

Structured full-stack project separated into **Backend (Express + SQLite)** and **Frontend (React + Vite)**.

## Folder Structure

- `Backend/` — Express.js REST API, authentication/RBAC middleware, business services, SQLite (`node:sqlite`), and automated API tests.
- `Frontend/` — React + Vite SPA, Code-128 barcode generator, fast barcode POS for employees, owner dashboard, stock restock, and receipt/label printing.

## Run Commands

1. **Start Express Backend** (runs on `http://127.0.0.1:5000`):
   ```powershell
   npm start --prefix Backend
   ```
2. **Start React Frontend Dev Server** (runs on `http://127.0.0.1:5173`, proxying `/api` to `5000`):
   ```powershell
   npm run dev --prefix Frontend
   ```
3. **Run Backend Tests**:
   ```powershell
   npm test --prefix Backend
   ```
4. **Build Frontend for Production** (automatically served by Backend on `:5000` if built):
   ```powershell
   npm run build --prefix Frontend
   ```
