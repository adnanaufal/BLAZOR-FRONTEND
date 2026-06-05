# InventoryHub - Optimized Full-Stack Inventory Management System

InventoryHub is a high-performance inventory tracking system built with a **Node.js/Express** backend serving a REST API, coupled with a premium **glassmorphic** frontend built using semantic HTML5, Vanilla CSS, and modern JavaScript.

---

## 🚀 Features & Architecture

### 1. Seamless Front-End to Back-End Communication
- **Standardized API Request Client**: A centralized API client in [script.js](public/script.js) manages `fetch` operations, parses JSON bodies, handles status codes, and displays real-time animated notifications for all operations.
- **Robust Error Handling**: Structured error responses from the backend are parsed and used to highlight invalid fields and show form-wide descriptive error alerts.

### 2. Standardized JSON Formats
The API uses structured JSON envelopes for all responses:
- **Success Response Envelope**:
  ```json
  {
    "success": true,
    "message": "Operation description",
    "data": { ... },
    "meta": { "totalItems": 24, "page": 1, "totalPages": 3 }
  }
  ```
- **Error Response Envelope**:
  ```json
  {
    "success": false,
    "error": "ValidationError | NotFoundError | DuplicateError",
    "message": "Overview of error condition",
    "details": [
      "field_name: Validation explanation message"
    ]
  }
  ```

### 3. Key Performance Optimizations (Using Gemini guidelines)
- **Client-Side Search Debouncing**: Typing in the search bar delays server queries by 300ms, consolidating rapid keypresses into a single API request and decreasing database queries.
- **In-Memory Server-Side Caching**: The server loads the database into memory cache on startup. Read queries are served instantly from cache, and write operations modify the cache and write to disk asynchronously to prevent I/O blocking.
- **Static Assets Caching**: Static middleware is configured with Cache-Control headers (`max-age` of 1 day) for assets to increase client-side speed.
- **Paginated Payload Delivery**: Instead of fetching full datasets, the frontend retrieves 5, 10, or 20 items per page, minimizing payload sizes and network latency.
- **Categories Cache**: Client caches categories in-memory to prevent redundant dropdown list fetching.

---

## 🛠️ Project Structure
```text
InventoryHub/
├── data/
│   └── inventory.json           # File-based JSON database
├── public/
│   ├── index.html               # Main dashboard HTML (SEO & Semantic structure)
│   ├── style.css                # Custom glassmorphic styling (Dark theme)
│   └── script.js                # Frontend API client & debounce logic
├── server.js                    # Express API server with caching & input validation
├── package.json                 # Dependency definitions
└── README.md                    # Project documentation
```

---

## 💻 Running the Project Locally

### Prerequisites
- Node.js installed (v18 or higher recommended).

### Setup and Start
1. Navigate to the project directory:
   ```bash
   cd InventoryHub
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server (runs with automatic reload):
   ```bash
   npm run dev
   ```
   *Alternative standard start:*
   ```bash
   npm start
   ```
4. Open your web browser and go to:
   ```text
   http://localhost:3000
   ```

---

## 🔍 Verification & Integration Checklist
- **Debounce Verification**: Open your browser's Developer Tools (F12) and go to the Network tab. Type quickly in the search bar. You should see only one API call triggered 300ms after you stop typing.
- **Validation Verification**: Open the **Add New Product** modal. Enter an empty name or negative price. Submit and verify that inputs are highlighted in red and that the error details are rendered in the form alert.
- **Persistence Verification**: Create a new product or record a stock adjustment. Open `data/inventory.json` and confirm that the record has been written successfully to disk.
