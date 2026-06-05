const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'data', 'inventory.json');

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files with caching options
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// In-Memory DB Cache
let dbCache = {
  categories: [],
  items: [],
  transactions: []
};

// Standardized Response Handlers
const sendSuccess = (res, data, message = 'Success', statusCode = 200, meta = null) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    ...(meta && { meta })
  });
};

const sendError = (res, errorType, message, details = [], statusCode = 400) => {
  return res.status(statusCode).json({
    success: false,
    error: errorType,
    message,
    details
  });
};

// Initialize DB and Load Cache
async function initDatabase() {
  try {
    // Ensure directory exists
    await fs.mkdir(path.dirname(DB_FILE), { recursive: true });
    
    try {
      const fileContent = await fs.readFile(DB_FILE, 'utf8');
      dbCache = JSON.parse(fileContent);
      console.log('Database loaded successfully into memory cache.');
    } catch (readErr) {
      if (readErr.code === 'ENOENT') {
        // File doesn't exist, save default cache
        await saveDatabaseAsync();
        console.log('Database file created with default values.');
      } else {
        throw readErr;
      }
    }
  } catch (err) {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  }
}

// Asynchronous File Persistence (Non-blocking)
async function saveDatabaseAsync() {
  try {
    const dataString = JSON.stringify(dbCache, null, 2);
    await fs.writeFile(DB_FILE, dataString, 'utf8');
  } catch (err) {
    console.error('Asynchronous DB save failed:', err);
  }
}

// Helper: Generate unique ID
function generateId(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).substr(2, 9)}`;
}

/* ==========================================
   API ENDPOINTS
   ========================================== */

// 1. CATEGORIES ENDPOINTS
app.get('/api/categories', (req, res) => {
  sendSuccess(res, dbCache.categories, 'Categories retrieved successfully');
});

app.post('/api/categories', async (req, res) => {
  const { name } = req.body;
  
  if (!name || typeof name !== 'string' || !name.trim()) {
    return sendError(res, 'ValidationError', 'Category name is required', ['name: Cannot be blank']);
  }
  
  const cleanName = name.trim();
  if (dbCache.categories.some(c => c.toLowerCase() === cleanName.toLowerCase())) {
    return sendError(res, 'DuplicateError', 'Category already exists');
  }
  
  dbCache.categories.push(cleanName);
  saveDatabaseAsync(); // Non-blocking file save
  
  sendSuccess(res, dbCache.categories, 'Category added successfully', 201);
});


// 2. ITEMS (INVENTORY) ENDPOINTS

// GET /api/items (With Search, Filter, Sorting, & Pagination)
app.get('/api/items', (req, res) => {
  let { search, category, lowStock, sortBy, sortOrder, page, limit } = req.query;
  
  // Base query results
  let results = [...dbCache.items];
  
  // 1. Text Search Optimization (Includes SKU & Name)
  if (search) {
    const query = search.toLowerCase().trim();
    results = results.filter(item => 
      item.name.toLowerCase().includes(query) || 
      item.sku.toLowerCase().includes(query)
    );
  }
  
  // 2. Filter by Category
  if (category) {
    results = results.filter(item => item.category.toLowerCase() === category.toLowerCase().trim());
  }
  
  // 3. Filter by Low Stock Warnings
  if (lowStock === 'true') {
    results = results.filter(item => item.quantity <= item.minStock);
  }
  
  // 4. Sorting
  sortBy = sortBy || 'name';
  sortOrder = sortOrder || 'asc';
  
  results.sort((a, b) => {
    let fieldA = a[sortBy];
    let fieldB = b[sortBy];
    
    if (typeof fieldA === 'string') {
      fieldA = fieldA.toLowerCase();
      fieldB = fieldB.toLowerCase();
    }
    
    if (fieldA < fieldB) return sortOrder === 'asc' ? -1 : 1;
    if (fieldA > fieldB) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });
  
  // 5. Pagination (Meta projection payload size optimization)
  const totalItems = results.length;
  const pageNum = parseInt(page) || 1;
  const limitNum = parseInt(limit) || 10;
  const startIndex = (pageNum - 1) * limitNum;
  const endIndex = pageNum * limitNum;
  
  const paginatedItems = results.slice(startIndex, endIndex);
  
  const meta = {
    totalItems,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.ceil(totalItems / limitNum)
  };
  
  sendSuccess(res, paginatedItems, 'Inventory items retrieved successfully', 200, meta);
});

// GET /api/items/:id
app.get('/api/items/:id', (req, res) => {
  const item = dbCache.items.find(i => i.id === req.params.id);
  if (!item) {
    return sendError(res, 'NotFoundError', 'Item not found', [], 404);
  }
  sendSuccess(res, item, 'Item details retrieved');
});

// POST /api/items (Create)
app.post('/api/items', (req, res) => {
  const { name, sku, category, quantity, minStock, price, notes } = req.body;
  const errors = [];
  
  // Inputs Validation
  if (!name || typeof name !== 'string' || !name.trim()) {
    errors.push('name: Item name is required and must be a string.');
  }
  if (!category || !dbCache.categories.includes(category)) {
    errors.push('category: Item category is invalid or missing.');
  }
  
  const qty = parseInt(quantity);
  if (isNaN(qty) || qty < 0) {
    errors.push('quantity: Quantity must be a non-negative integer.');
  }
  
  const minStk = parseInt(minStock);
  if (isNaN(minStk) || minStk < 0) {
    errors.push('minStock: Minimum stock threshold must be a non-negative integer.');
  }
  
  const itemPrice = parseFloat(price);
  if (isNaN(itemPrice) || itemPrice <= 0) {
    errors.push('price: Price must be a positive number greater than 0.');
  }
  
  // Unique SKU check
  const finalSku = (sku && sku.trim()) ? sku.trim().toUpperCase() : `SKU-${Date.now().toString().slice(-6)}`;
  if (dbCache.items.some(i => i.sku === finalSku)) {
    errors.push('sku: An item with this SKU already exists.');
  }
  
  if (errors.length > 0) {
    return sendError(res, 'ValidationError', 'Failed to validate item inputs', errors);
  }
  
  const newItem = {
    id: generateId('item'),
    name: name.trim(),
    sku: finalSku,
    category,
    quantity: qty,
    minStock: minStk,
    price: Math.round(itemPrice * 100) / 100, // round to 2 decimals
    lastUpdated: new Date().toISOString(),
    notes: (notes && notes.trim()) || ''
  };
  
  dbCache.items.push(newItem);
  
  // Log transaction auto-history
  const newTx = {
    id: generateId('tx'),
    itemId: newItem.id,
    itemName: newItem.name,
    type: 'Stock In',
    quantity: newItem.quantity,
    timestamp: new Date().toISOString(),
    notes: 'Initial inventory creation'
  };
  dbCache.transactions.unshift(newTx);
  
  saveDatabaseAsync(); // Save to disk asynchronously
  
  sendSuccess(res, newItem, 'Item created successfully', 201);
});

// PUT /api/items/:id (Update)
app.put('/api/items/:id', (req, res) => {
  const itemId = req.params.id;
  const itemIndex = dbCache.items.findIndex(i => i.id === itemId);
  
  if (itemIndex === -1) {
    return sendError(res, 'NotFoundError', 'Item not found', [], 404);
  }
  
  const currentItem = dbCache.items[itemIndex];
  const { name, sku, category, minStock, price, notes } = req.body;
  const errors = [];
  
  // Inputs Validation
  if (name !== undefined && (!name || typeof name !== 'string' || !name.trim())) {
    errors.push('name: Item name cannot be blank.');
  }
  if (category !== undefined && !dbCache.categories.includes(category)) {
    errors.push('category: Category is invalid.');
  }
  
  if (minStock !== undefined) {
    const minStk = parseInt(minStock);
    if (isNaN(minStk) || minStk < 0) {
      errors.push('minStock: Minimum stock threshold must be a non-negative integer.');
    }
  }
  
  if (price !== undefined) {
    const itemPrice = parseFloat(price);
    if (isNaN(itemPrice) || itemPrice <= 0) {
      errors.push('price: Price must be a positive number greater than 0.');
    }
  }
  
  if (sku !== undefined) {
    const finalSku = sku.trim().toUpperCase();
    if (!finalSku) {
      errors.push('sku: SKU cannot be blank.');
    } else if (dbCache.items.some(i => i.sku === finalSku && i.id !== itemId)) {
      errors.push('sku: Another item already uses this SKU.');
    }
  }
  
  if (errors.length > 0) {
    return sendError(res, 'ValidationError', 'Failed to validate item updates', errors);
  }
  
  // Update fields
  const updatedItem = {
    ...currentItem,
    ...(name !== undefined && { name: name.trim() }),
    ...(sku !== undefined && { sku: sku.trim().toUpperCase() }),
    ...(category !== undefined && { category }),
    ...(minStock !== undefined && { minStock: parseInt(minStock) }),
    ...(price !== undefined && { price: Math.round(parseFloat(price) * 100) / 100 }),
    ...(notes !== undefined && { notes: notes.trim() }),
    lastUpdated: new Date().toISOString()
  };
  
  dbCache.items[itemIndex] = updatedItem;
  saveDatabaseAsync();
  
  sendSuccess(res, updatedItem, 'Item updated successfully');
});

// DELETE /api/items/:id
app.delete('/api/items/:id', (req, res) => {
  const itemId = req.params.id;
  const itemIndex = dbCache.items.findIndex(i => i.id === itemId);
  
  if (itemIndex === -1) {
    return sendError(res, 'NotFoundError', 'Item not found', [], 404);
  }
  
  const removedItem = dbCache.items.splice(itemIndex, 1)[0];
  
  // Log deletion in transactions
  const newTx = {
    id: generateId('tx'),
    itemId: itemId,
    itemName: removedItem.name,
    type: 'Stock Out',
    quantity: removedItem.quantity,
    timestamp: new Date().toISOString(),
    notes: 'Item removed from inventory system.'
  };
  dbCache.transactions.unshift(newTx);
  
  saveDatabaseAsync();
  
  sendSuccess(res, { id: itemId }, `Item "${removedItem.name}" deleted successfully`);
});


// 3. TRANSACTION / STOCK MOVEMENT ENDPOINTS

// POST /api/items/:id/stock-movement (Adjust stock level)
app.post('/api/items/:id/stock-movement', (req, res) => {
  const itemId = req.params.id;
  const itemIndex = dbCache.items.findIndex(i => i.id === itemId);
  
  if (itemIndex === -1) {
    return sendError(res, 'NotFoundError', 'Item not found', [], 404);
  }
  
  const item = dbCache.items[itemIndex];
  const { type, quantity, notes } = req.body;
  const errors = [];
  
  // Type validation
  if (type !== 'Stock In' && type !== 'Stock Out') {
    errors.push('type: Movement type must be either "Stock In" or "Stock Out".');
  }
  
  // Quantity validation
  const qty = parseInt(quantity);
  if (isNaN(qty) || qty <= 0) {
    errors.push('quantity: Movement quantity must be a positive integer greater than 0.');
  }
  
  // Prevent negative stock levels
  if (type === 'Stock Out' && item.quantity - qty < 0) {
    errors.push(`quantity: Insufficient stock. Cannot issue ${qty} units. Only ${item.quantity} units available.`);
  }
  
  if (errors.length > 0) {
    return sendError(res, 'ValidationError', 'Invalid stock movement details', errors);
  }
  
  // Adjust stock quantity
  const oldQty = item.quantity;
  const newQty = type === 'Stock In' ? oldQty + qty : oldQty - qty;
  
  item.quantity = newQty;
  item.lastUpdated = new Date().toISOString();
  
  // Log movement
  const newTx = {
    id: generateId('tx'),
    itemId: itemId,
    itemName: item.name,
    type,
    quantity: qty,
    timestamp: new Date().toISOString(),
    notes: (notes && notes.trim()) || 'Manual stock adjustment'
  };
  
  dbCache.transactions.unshift(newTx);
  saveDatabaseAsync();
  
  sendSuccess(res, { item, transaction: newTx }, `${type} adjustment completed successfully`);
});

// GET /api/transactions (History)
app.get('/api/transactions', (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const subset = dbCache.transactions.slice(0, limit);
  sendSuccess(res, subset, 'Transactions history retrieved successfully');
});

// Global Fallback for unmatched API routes
app.all('/api/*', (req, res) => {
  sendError(res, 'RouteError', 'Endpoint not found', [`Path: ${req.originalUrl}`], 404);
});

// Start Server
initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`InventoryHub backend serving at http://localhost:${PORT}`);
  });
});
