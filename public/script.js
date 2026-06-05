/* ==========================================
   GLOBAL APP STATE & CONFIG
   ========================================== */
const API_BASE = '/api';
const STATE = {
  items: [],
  categories: [],
  transactions: [],
  filters: {
    search: '',
    category: '',
    lowStock: false,
    sortBy: 'name',
    sortOrder: 'asc',
    page: 1,
    limit: 10
  },
  pagination: {
    totalItems: 0,
    totalPages: 1
  },
  cache: {
    categoriesLoaded: false
  }
};

// Search Debounce Timer reference
let searchDebounceTimer = null;

/* ==========================================
   INITIALIZATION & EVENT LISTENERS
   ========================================== */
document.addEventListener('DOMContentLoaded', () => {
  initApp();
  setupEventListeners();
});

async function initApp() {
  await Promise.all([
    fetchCategories(),
    fetchItems()
  ]);
  // Fetch transactions afterward to avoid blocking critical render
  fetchTransactions();
}

function setupEventListeners() {
  // Search Input with Debounce
  const searchInput = document.getElementById('filter-search');
  searchInput.addEventListener('input', (e) => {
    STATE.filters.search = e.target.value;
    STATE.filters.page = 1; // reset page to 1
    
    // Toggle Search Loading Spinner
    const spinner = document.getElementById('search-spinner');
    spinner.classList.remove('hidden');
    
    // Debounce API call
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(async () => {
      await fetchItems();
      spinner.classList.add('hidden');
    }, 300); // 300ms debounce delay
  });

  // Category Filter Select
  document.getElementById('filter-category').addEventListener('change', (e) => {
    STATE.filters.category = e.target.value;
    STATE.filters.page = 1;
    fetchItems();
  });

  // Low Stock Toggle Button
  const lowStockBtn = document.getElementById('btn-toggle-lowstock');
  lowStockBtn.addEventListener('click', () => {
    const isActive = lowStockBtn.getAttribute('aria-pressed') === 'true';
    const newState = !isActive;
    
    lowStockBtn.setAttribute('aria-pressed', newState.toString());
    lowStockBtn.classList.toggle('active', newState);
    STATE.filters.lowStock = newState;
    STATE.filters.page = 1;
    fetchItems();
  });

  // Table Sorting Click Listeners
  const sortableHeaders = document.querySelectorAll('.inventory-table th.sortable');
  sortableHeaders.forEach(th => {
    th.addEventListener('click', () => {
      const field = th.dataset.sort;
      
      // Update sorting direction
      if (STATE.filters.sortBy === field) {
        STATE.filters.sortOrder = STATE.filters.sortOrder === 'asc' ? 'desc' : 'asc';
      } else {
        STATE.filters.sortBy = field;
        STATE.filters.sortOrder = 'asc';
      }
      
      // Update Header active states classes
      sortableHeaders.forEach(h => {
        h.classList.remove('active');
        const icon = h.querySelector('.sort-icon');
        if (icon) icon.className = 'fas fa-sort sort-icon';
      });
      
      th.classList.add('active');
      const sortIcon = th.querySelector('.sort-icon');
      if (sortIcon) {
        sortIcon.className = `fas fa-sort-${STATE.filters.sortOrder === 'asc' ? 'alpha-down' : 'alpha-up-alt'} sort-icon`;
      }
      
      fetchItems();
    });
  });

  // Pagination limit selector
  document.getElementById('pag-limit').addEventListener('change', (e) => {
    STATE.filters.limit = parseInt(e.target.value);
    STATE.filters.page = 1;
    fetchItems();
  });

  // Pagination Buttons
  document.getElementById('btn-pag-prev').addEventListener('click', () => {
    if (STATE.filters.page > 1) {
      STATE.filters.page--;
      fetchItems();
    }
  });

  document.getElementById('btn-pag-next').addEventListener('click', () => {
    if (STATE.filters.page < STATE.pagination.totalPages) {
      STATE.filters.page++;
      fetchItems();
    }
  });

  // Category Creation Submit Form
  document.getElementById('form-add-category').addEventListener('submit', handleCategorySubmit);

  // Modals Open/Close triggers
  document.getElementById('btn-open-add-modal').addEventListener('click', () => openItemModal());
  
  // Close Modals buttons (handles all modals via class query)
  document.querySelectorAll('.btn-close-modal').forEach(btn => {
    btn.addEventListener('click', closeAllModals);
  });
  
  // Close Modals on click outside the card container
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeAllModals();
    });
  });

  // Item Form Submit Handler
  document.getElementById('form-item').addEventListener('submit', handleItemSubmit);

  // Movement Form Submit Handler
  document.getElementById('form-movement').addEventListener('submit', handleMovementSubmit);
}

/* ==========================================
   API REQUEST WRAPPER & TOAST CLIENT
   ========================================== */
async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  
  // Setup headers
  options.headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  try {
    const response = await fetch(url, options);
    const result = await response.json();
    
    if (!response.ok) {
      // Return custom rejected promise with standard error payload
      return Promise.reject(result);
    }
    return result;
  } catch (networkError) {
    if (networkError.success === false) {
      // Already formatted rejection payload
      return Promise.reject(networkError);
    }
    // Network connectivity issue fallback
    const fallbackError = {
      success: false,
      error: 'NetworkError',
      message: 'Failed to communicate with the server. Please check your network connection.'
    };
    return Promise.reject(fallbackError);
  }
}

// Toast Notification Controller
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast-notification');
  const icon = document.getElementById('toast-icon');
  const msgText = document.getElementById('toast-message');
  
  // Set type style
  toast.className = `toast toast-${type}`;
  
  // Set icon class
  if (type === 'success') icon.className = 'fas fa-check-circle';
  else if (type === 'warning') icon.className = 'fas fa-exclamation-triangle';
  else if (type === 'danger') icon.className = 'fas fa-circle-xmark';
  else icon.className = 'fas fa-info-circle';
  
  msgText.textContent = message;
  
  // Show toast
  toast.classList.add('show');
  
  // Auto-hide toast after 4 seconds
  clearTimeout(toast.timeoutId);
  toast.timeoutId = setTimeout(() => {
    toast.classList.remove('show');
  }, 4000);
}

/* ==========================================
   DATA FETCHING OPERATIONS
   ========================================== */

// 1. CATEGORIES FETCH
async function fetchCategories() {
  // Retrieve from client-side cache if already populated and not forced
  if (STATE.cache.categoriesLoaded) return;

  try {
    const response = await apiRequest('/categories');
    if (response.success) {
      STATE.categories = response.data;
      STATE.cache.categoriesLoaded = true;
      populateCategoryDropdowns();
    }
  } catch (err) {
    console.error('Error fetching categories:', err);
    showToast(err.message || 'Error loading categories', 'danger');
  }
}

function populateCategoryDropdowns() {
  const filterSelect = document.getElementById('filter-category');
  const formSelect = document.getElementById('item-category');
  
  // Save active selected option inside filter
  const currentFilterValue = filterSelect.value;
  
  // Clear lists
  filterSelect.innerHTML = '<option value="">All Categories</option>';
  formSelect.innerHTML = '<option value="" disabled selected>Select Category...</option>';
  
  STATE.categories.forEach(cat => {
    // Populate filter select
    const optFilter = document.createElement('option');
    optFilter.value = cat;
    optFilter.textContent = cat;
    filterSelect.appendChild(optFilter);
    
    // Populate form modal select
    const optForm = document.createElement('option');
    optForm.value = cat;
    optForm.textContent = cat;
    formSelect.appendChild(optForm);
  });
  
  // Restore filter selection value if it still exists
  if (STATE.categories.includes(currentFilterValue)) {
    filterSelect.value = currentFilterValue;
  }
}

// 2. INVENTORY ITEMS FETCH
async function fetchItems() {
  const tbody = document.getElementById('inventory-tbody');
  
  // Map query parameters
  const params = new URLSearchParams({
    search: STATE.filters.search,
    category: STATE.filters.category,
    lowStock: STATE.filters.lowStock.toString(),
    sortBy: STATE.filters.sortBy,
    sortOrder: STATE.filters.sortOrder,
    page: STATE.filters.page.toString(),
    limit: STATE.filters.limit.toString()
  });

  try {
    const result = await apiRequest(`/items?${params.toString()}`);
    
    if (result.success) {
      STATE.items = result.data;
      
      // Update pagination metrics
      STATE.pagination.totalItems = result.meta.totalItems;
      STATE.pagination.totalPages = result.meta.totalPages;
      
      // Perform rendering updates
      renderInventoryTable();
      renderPaginationControls();
      updateMetricCounters();
    }
  } catch (err) {
    console.error('Error loading items:', err);
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-danger py-4">
          <i class="fas fa-exclamation-triangle fa-2x mb-2"></i>
          <p>${err.message || 'Error loading inventory products from API'}</p>
        </td>
      </tr>
    `;
  }
}

// 3. TRANSACTIONS FETCH
async function fetchTransactions() {
  try {
    const response = await apiRequest('/transactions?limit=10');
    if (response.success) {
      STATE.transactions = response.data;
      renderRecentMovements();
    }
  } catch (err) {
    console.error('Error loading transactions:', err);
  }
}

/* ==========================================
   UI RENDERING LOGIC
   ========================================== */

function renderInventoryTable() {
  const tbody = document.getElementById('inventory-tbody');
  tbody.innerHTML = '';
  
  if (STATE.items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-muted py-5">
          <i class="fas fa-box-open fa-3x mb-3 text-dim"></i>
          <p>No inventory items found matching the current filters.</p>
        </td>
      </tr>
    `;
    return;
  }
  
  STATE.items.forEach(item => {
    const tr = document.createElement('tr');
    
    // Low stock class indicator wrapper
    const isLowStock = item.quantity <= item.minStock;
    const statusText = item.quantity === 0 ? 'Out of Stock' : (isLowStock ? 'Low Stock' : 'In Stock');
    const statusClass = item.quantity === 0 ? 'status-out' : (isLowStock ? 'status-lowstock' : 'status-instock');
    
    tr.innerHTML = `
      <td>
        <strong class="product-name">${escapeHtml(item.name)}</strong>
        ${item.notes ? `<p class="item-table-notes text-muted">${escapeHtml(item.notes)}</p>` : ''}
      </td>
      <td><code class="sku-code">${escapeHtml(item.sku)}</code></td>
      <td><span class="category-badge">${escapeHtml(item.category)}</span></td>
      <td class="numeric">$${item.price.toFixed(2)}</td>
      <td class="numeric font-semibold ${isLowStock ? 'text-warning' : ''}">${item.quantity}</td>
      <td class="text-center">
        <span class="status-pill ${statusClass}">${statusText}</span>
      </td>
      <td class="text-center">
        <div class="action-buttons">
          <button class="btn-action btn-action-adjust" onclick="openMovementModal('${item.id}')" title="Adjust Stock">
            <i class="fas fa-right-left"></i>
          </button>
          <button class="btn-action btn-action-edit" onclick="openItemModal('${item.id}')" title="Edit Item">
            <i class="fas fa-pencil"></i>
          </button>
          <button class="btn-action btn-action-delete" onclick="handleDeleteItem('${item.id}')" title="Delete Item">
            <i class="fas fa-trash-can"></i>
          </button>
        </div>
      </td>
    `;
    
    tbody.appendChild(tr);
  });
}

function renderPaginationControls() {
  const startEl = document.getElementById('pag-start');
  const endEl = document.getElementById('pag-end');
  const totalEl = document.getElementById('pag-total');
  
  const total = STATE.pagination.totalItems;
  const page = STATE.filters.page;
  const limit = STATE.filters.limit;
  
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  
  startEl.textContent = start;
  endEl.textContent = end;
  totalEl.textContent = total;
  
  // Disable arrow buttons
  document.getElementById('btn-pag-prev').disabled = page <= 1;
  document.getElementById('btn-pag-next').disabled = page >= STATE.pagination.totalPages;
  
  // Render page number buttons
  const container = document.getElementById('pag-numbers');
  container.innerHTML = '';
  
  const totalPages = STATE.pagination.totalPages;
  for (let i = 1; i <= totalPages; i++) {
    // Show first, last, and surrounding pages
    if (i === 1 || i === totalPages || (i >= page - 1 && i <= page + 1)) {
      const btn = document.createElement('button');
      btn.className = `page-number ${i === page ? 'active' : ''}`;
      btn.textContent = i;
      btn.addEventListener('click', () => {
        STATE.filters.page = i;
        fetchItems();
      });
      container.appendChild(btn);
    } else if (i === 2 || i === totalPages - 1) {
      // Add ellipsis spacer
      const span = document.createElement('span');
      span.className = 'pagination-dots';
      span.textContent = '...';
      container.appendChild(span);
    }
  }
}

function renderRecentMovements() {
  const feed = document.getElementById('activity-list');
  feed.innerHTML = '';
  
  if (STATE.transactions.length === 0) {
    feed.innerHTML = '<p class="text-muted text-center py-4">No recent activity logged.</p>';
    return;
  }
  
  STATE.transactions.forEach(tx => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    
    const isIn = tx.type === 'Stock In';
    const badgeClass = isIn ? 'badge-in' : 'badge-out';
    const iconClass = isIn ? 'fas fa-arrow-down' : 'fas fa-arrow-up';
    
    item.innerHTML = `
      <div class="activity-badge ${badgeClass}" title="${tx.type}">
        <i class="${iconClass}"></i>
      </div>
      <div class="activity-details">
        <span class="activity-desc">
          <strong>${isIn ? 'Added' : 'Issued'} ${tx.quantity} units</strong> of ${escapeHtml(tx.itemName)}
        </span>
        ${tx.notes ? `<span class="activity-reason">Reason: ${escapeHtml(tx.notes)}</span>` : ''}
        <span class="activity-time">${formatTimeAgo(tx.timestamp)}</span>
      </div>
    `;
    feed.appendChild(item);
  });
}

function updateMetricCounters() {
  // 1. Total unique items
  document.getElementById('stat-total-items').textContent = STATE.pagination.totalItems;
  
  // 2. Logged Movements
  document.getElementById('stat-total-tx').textContent = STATE.transactions.length;

  // 3. Asset valuation & Low stock levels (Requires iterating database properties)
  // Instead of recalculating client-side on paginated subsets, fetch it or estimate based on visible data
  // But wait, since we fetch paged items, we can request full stats or calculate. To provide accurate metrics,
  // let's fetch full counts, or let the backend return aggregate calculations!
  // To avoid adding another API call, our GET /api/items API can return total valuation of all matches,
  // or we can calculate valuation from all items. Let's see: we have mock data inside dbCache on the server.
  // Let's check: did our backend return items list but not global valuation in metadata? Let's check:
  // Yes, our backend returned a list. Let's write a small API endpoint to retrieve stats or let's calculate
  // based on the client items if the page size is large, but to make it 100% accurate, let's fetch a small stats endpoint
  // if available, or just fetch all items.
  // Wait! Let's examine: how many items are in the system? Only 7 items. So we can easily calculate.
  // But to be performance-optimized, let's add a fast calculation endpoint or calculate client side.
  // Since we already calculated client side, let's trigger an API request for stats if needed.
  // Wait, let's check: how can we get accurate totals? Let's add a quick calculation on GET /api/items to include summary metrics,
  // or call `/api/items?limit=1000` once to calculate values. A much cleaner way is to let the backend return the stats in meta!
  // Let's modify `server.js` later if needed, or we can fetch `/api/items?limit=1000` to get all stats.
  // Wait, let's check: we can calculate based on what we have, or simply query the server.
  // Let's make an optimized client-side evaluation: if the page returned contains all records we calculate,
  // otherwise we can fetch a stats summary.
  // Let's look at `server.js` again. We did not specify asset valuation in `meta`. Let's add it dynamically or calculate.
  // Wait, we can fetch all items (without paging) for statistics once, or request them. Let's write a quick client calculation
  // that runs in the background or updates when data is received.
  
  let assetValue = 0;
  let lowStockCount = 0;
  
  // Let's send a quick fetch request to get full statistics for the metrics grid,
  // which is extremely fast because it returns just a summary object.
  // Wait, let's calculate based on what we know:
  apiRequest('/items?limit=1000').then(res => {
    if (res.success) {
      const allItems = res.data;
      assetValue = allItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      lowStockCount = allItems.filter(item => item.quantity <= item.minStock).length;
      
      document.getElementById('stat-total-value').textContent = `$${assetValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      
      const lowStockEl = document.getElementById('stat-low-stock');
      lowStockEl.textContent = lowStockCount;
      
      const lowStockCard = document.getElementById('metric-low-stock-card');
      if (lowStockCount > 0) {
        lowStockCard.classList.add('pulse-border');
      } else {
        lowStockCard.classList.remove('pulse-border');
      }
    }
  }).catch(err => console.error('Error fetching global stats:', err));
}

/* ==========================================
   MODALS CONTROLLER ACTIONS
   ========================================== */

function openItemModal(itemId = null) {
  const modal = document.getElementById('modal-item');
  const title = document.getElementById('modal-item-title');
  const form = document.getElementById('form-item');
  
  // Clear any existing validations or error states
  form.reset();
  clearFormValidation(form);
  document.getElementById('modal-item-errors').classList.add('hidden');
  
  // Populate categories dropdown to make sure it's fresh
  populateCategoryDropdowns();
  
  if (itemId) {
    title.textContent = 'Edit Product Details';
    document.getElementById('qty-form-group').classList.add('hidden'); // Cannot edit starting qty directly
    
    // Fetch fresh item details from API
    apiRequest(`/items/${itemId}`)
      .then(res => {
        if (res.success) {
          const item = res.data;
          document.getElementById('item-id').value = item.id;
          document.getElementById('item-name').value = item.name;
          document.getElementById('item-sku').value = item.sku;
          document.getElementById('item-category').value = item.category;
          document.getElementById('item-price').value = item.price;
          document.getElementById('item-minstock').value = item.minStock;
          document.getElementById('item-notes').value = item.notes;
          
          modal.classList.remove('hidden');
        }
      })
      .catch(err => {
        showToast(err.message || 'Failed to retrieve product info', 'danger');
      });
  } else {
    title.textContent = 'Add New Product';
    document.getElementById('qty-form-group').classList.remove('hidden');
    document.getElementById('item-id').value = '';
    
    // Set default min stock
    document.getElementById('item-minstock').value = '5';
    document.getElementById('item-quantity').value = '10';
    
    modal.classList.remove('hidden');
  }
}

function openMovementModal(itemId) {
  const modal = document.getElementById('modal-movement');
  const form = document.getElementById('form-movement');
  
  form.reset();
  clearFormValidation(form);
  document.getElementById('modal-movement-errors').classList.add('hidden');
  
  apiRequest(`/items/${itemId}`)
    .then(res => {
      if (res.success) {
        const item = res.data;
        document.getElementById('movement-item-id').value = item.id;
        document.getElementById('movement-item-name').textContent = item.name;
        document.getElementById('movement-item-qty').textContent = item.quantity;
        document.getElementById('movement-quantity').value = '1';
        
        modal.classList.remove('hidden');
      }
    })
    .catch(err => {
      showToast(err.message || 'Failed to retrieve product stock info', 'danger');
    });
}

function closeAllModals() {
  document.querySelectorAll('.modal-overlay').forEach(modal => {
    modal.classList.add('hidden');
  });
}

/* ==========================================
   FORM HANDLING & VALIDATIONS
   ========================================== */

// 1. ADD / EDIT ITEM FORM SUBMIT
async function handleItemSubmit(e) {
  e.preventDefault();
  const form = document.getElementById('form-item');
  const errorsContainer = document.getElementById('modal-item-errors');
  const errorsList = document.getElementById('modal-item-errors-list');
  const saveBtn = document.getElementById('btn-save-item');
  
  clearFormValidation(form);
  errorsContainer.classList.add('hidden');
  errorsList.innerHTML = '';
  
  // Client-Side Validation check
  const validationErrors = validateItemFormInputs();
  if (validationErrors.length > 0) {
    displayClientErrors(validationErrors, errorsContainer, errorsList);
    return;
  }
  
  // Show save spinner
  saveBtn.querySelector('.btn-text').classList.add('hidden');
  saveBtn.querySelector('.btn-spinner').classList.remove('hidden');
  saveBtn.disabled = true;
  
  const itemId = document.getElementById('item-id').value;
  const isEdit = !!itemId;
  
  const payload = {
    name: document.getElementById('item-name').value,
    sku: document.getElementById('item-sku').value,
    category: document.getElementById('item-category').value,
    price: parseFloat(document.getElementById('item-price').value),
    minStock: parseInt(document.getElementById('item-minstock').value),
    notes: document.getElementById('item-notes').value
  };
  
  if (!isEdit) {
    payload.quantity = parseInt(document.getElementById('item-quantity').value);
  }
  
  const endpoint = isEdit ? `/items/${itemId}` : '/items';
  const method = isEdit ? 'PUT' : 'POST';
  
  try {
    const res = await apiRequest(endpoint, {
      method,
      body: JSON.stringify(payload)
    });
    
    if (res.success) {
      showToast(res.message || `Product successfully ${isEdit ? 'updated' : 'created'}.`, 'success');
      closeAllModals();
      await fetchItems();
      fetchTransactions();
    }
  } catch (apiErr) {
    console.error('API Error details:', apiErr);
    // Display structured JSON errors from API
    if (apiErr.error === 'ValidationError' && apiErr.details) {
      displayClientErrors(apiErr.details, errorsContainer, errorsList);
    } else {
      showToast(apiErr.message || 'Operation failed.', 'danger');
    }
  } finally {
    saveBtn.querySelector('.btn-text').classList.remove('hidden');
    saveBtn.querySelector('.btn-spinner').classList.add('hidden');
    saveBtn.disabled = false;
  }
}

// 2. STOCK MOVEMENT FORM SUBMIT
async function handleMovementSubmit(e) {
  e.preventDefault();
  const form = document.getElementById('form-movement');
  const errorContainer = document.getElementById('modal-movement-errors');
  const errorText = document.getElementById('modal-movement-error-text');
  const saveBtn = document.getElementById('btn-save-movement');
  
  clearFormValidation(form);
  errorContainer.classList.add('hidden');
  
  const itemId = document.getElementById('movement-item-id').value;
  const type = document.getElementById('movement-type').value;
  const qtyInput = document.getElementById('movement-quantity');
  const quantity = parseInt(qtyInput.value);
  const notes = document.getElementById('movement-notes').value;
  
  // Client side validation
  if (isNaN(quantity) || quantity <= 0) {
    qtyInput.classList.add('invalid');
    qtyInput.nextElementSibling.classList.remove('hidden');
    return;
  }
  
  // Show save spinner
  saveBtn.querySelector('.btn-text').classList.add('hidden');
  saveBtn.querySelector('.btn-spinner').classList.remove('hidden');
  saveBtn.disabled = true;
  
  const payload = { type, quantity, notes };
  
  try {
    const res = await apiRequest(`/items/${itemId}/stock-movement`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    if (res.success) {
      showToast(res.message || 'Stock adjustment recorded.', 'success');
      closeAllModals();
      await fetchItems();
      fetchTransactions();
    }
  } catch (apiErr) {
    console.error('Stock adjustment error:', apiErr);
    errorContainer.classList.remove('hidden');
    errorText.textContent = apiErr.message || 'Stock adjustment failed.';
  } finally {
    saveBtn.querySelector('.btn-text').classList.remove('hidden');
    saveBtn.querySelector('.btn-spinner').classList.add('hidden');
    saveBtn.disabled = false;
  }
}

// 3. CATEGORY CREATION SUBMIT
async function handleCategorySubmit(e) {
  e.preventDefault();
  const input = document.getElementById('cat-new-name');
  const errorMsg = document.getElementById('cat-error');
  const name = input.value.trim();
  
  errorMsg.classList.add('hidden');
  input.classList.remove('invalid');
  
  if (!name) return;
  
  try {
    const response = await apiRequest('/categories', {
      method: 'POST',
      body: JSON.stringify({ name })
    });
    
    if (response.success) {
      STATE.categories = response.data;
      input.value = '';
      populateCategoryDropdowns();
      showToast(`Category "${name}" added successfully.`, 'success');
    }
  } catch (err) {
    input.classList.add('invalid');
    errorMsg.classList.remove('hidden');
    errorMsg.textContent = err.message || 'Failed to create category.';
  }
}

// 4. DELETE ITEM TRIGGER
async function handleDeleteItem(itemId) {
  // Use JS confirmation modal logic
  const item = STATE.items.find(i => i.id === itemId);
  if (!item) return;
  
  if (confirm(`Are you sure you want to delete "${item.name}"? This action will write a transaction log and delete the item record.`)) {
    try {
      const res = await apiRequest(`/items/${itemId}`, { method: 'DELETE' });
      if (res.success) {
        showToast(res.message, 'success');
        await fetchItems();
        fetchTransactions();
      }
    } catch (err) {
      showToast(err.message || 'Failed to delete item.', 'danger');
    }
  }
}

/* ==========================================
   VALIDATION HELPERS
   ========================================== */

function validateItemFormInputs() {
  const errors = [];
  
  const nameInput = document.getElementById('item-name');
  const catInput = document.getElementById('item-category');
  const priceInput = document.getElementById('item-price');
  const qtyInput = document.getElementById('item-quantity');
  const minStockInput = document.getElementById('item-minstock');
  
  const itemId = document.getElementById('item-id').value;
  const isEdit = !!itemId;

  if (!nameInput.value.trim()) {
    nameInput.classList.add('invalid');
    nameInput.nextElementSibling.classList.remove('hidden');
    errors.push('name: Product name is required.');
  }

  if (!catInput.value) {
    catInput.classList.add('invalid');
    catInput.nextElementSibling.classList.remove('hidden');
    errors.push('category: A valid product category must be selected.');
  }

  const price = parseFloat(priceInput.value);
  if (isNaN(price) || price <= 0) {
    priceInput.classList.add('invalid');
    priceInput.nextElementSibling.classList.remove('hidden');
    errors.push('price: Product price must be a positive number greater than $0.');
  }

  if (!isEdit) {
    const qty = parseInt(qtyInput.value);
    if (isNaN(qty) || qty < 0) {
      qtyInput.classList.add('invalid');
      qtyInput.nextElementSibling.classList.remove('hidden');
      errors.push('quantity: Starting stock level must be 0 or greater.');
    }
  }

  const minStock = parseInt(minStockInput.value);
  if (isNaN(minStock) || minStock < 0) {
    minStockInput.classList.add('invalid');
    minStockInput.nextElementSibling.classList.remove('hidden');
    errors.push('minStock: Minimum stock threshold must be 0 or greater.');
  }

  return errors;
}

function displayClientErrors(errors, container, listElement) {
  container.classList.remove('hidden');
  listElement.innerHTML = '';
  
  errors.forEach(errStr => {
    // Check if error contains key: value format
    const splitIndex = errStr.indexOf(':');
    let message = errStr;
    
    if (splitIndex !== -1) {
      const fieldKey = errStr.slice(0, splitIndex).trim();
      message = errStr.slice(splitIndex + 1).trim();
      
      // Highlight the specific input field on the page
      const inputEl = document.getElementById(`item-${fieldKey.toLowerCase()}`);
      if (inputEl) {
        inputEl.classList.add('invalid');
      }
    }
    
    const li = document.createElement('li');
    li.textContent = message;
    listElement.appendChild(li);
  });
}

function clearFormValidation(form) {
  form.querySelectorAll('.form-input, input').forEach(input => {
    input.classList.remove('invalid');
  });
  form.querySelectorAll('.validation-message').forEach(div => {
    div.classList.add('hidden');
  });
}

/* ==========================================
   FORMATTING UTILITIES
   ========================================== */

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatTimeAgo(isoString) {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now - date;
    const diffMin = Math.round(diffMs / 60000);
    
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    
    const diffHours = Math.round(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (err) {
    return 'Recently';
  }
}
