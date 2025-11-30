// Global Configuration
const API_BASE = 'http://localhost:5000/api';

// Utility Functions
function showAlert(message, type = 'error') {
    const alertContainer = document.getElementById('alertContainer') || createAlertContainer();
    
    const alert = document.createElement('div');
    alert.className = `alert alert-${type}`;
    alert.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-triangle'}"></i>
        ${message}
        <button class="alert-close" onclick="this.parentElement.remove()">
            <i class="fas fa-times"></i>
        </button>
    `;
    
    alertContainer.appendChild(alert);
    setTimeout(() => alert.remove(), 5000);
}

function createAlertContainer() {
    const container = document.createElement('div');
    container.id = 'alertContainer';
    container.style.position = 'fixed';
    container.style.top = '20px';
    container.style.right = '20px';
    container.style.zIndex = '10000';
    document.body.appendChild(container);
    return container;
}

// Cart Management
class CartManager {
    constructor() {
        this.cartKey = 'steelthread_cart';
        this.cart = this.loadCart();
        this.updateCartCount();
    }

    loadCart() {
        try {
            return JSON.parse(localStorage.getItem(this.cartKey)) || [];
        } catch (error) {
            return [];
        }
    }

    saveCart() {
        localStorage.setItem(this.cartKey, JSON.stringify(this.cart));
        this.updateCartCount();
    }

    updateCartCount() {
        const count = this.getTotalItems();
        document.querySelectorAll('#cartCount').forEach(element => {
            element.textContent = count;
        });
    }

    getTotalItems() {
        return this.cart.reduce((sum, item) => sum + item.quantity, 0);
    }

    async addItem(productId, quantity = 1) {
        try {
            const response = await fetch(`${API_BASE}/products/${productId}`);
            const result = await response.json();
            
            if (!result.success) throw new Error('Product not found');
            
            const product = result.data;
            const existingItem = this.cart.find(item => item.productId === productId);

            if (existingItem) {
                if (existingItem.quantity + quantity > product.stock) {
                    throw new Error(`Only ${product.stock - existingItem.quantity} more available`);
                }
                existingItem.quantity += quantity;
            } else {
                // Handle image URL properly
                let imageUrl = 'https://via.placeholder.com/300x300?text=No+Image';
                if (product.images && product.images.length > 0) {
                    const img = product.images[0];
                    if (img.startsWith('http://') || img.startsWith('https://')) {
                        imageUrl = img;
                    } else if (img.startsWith('/')) {
                        imageUrl = `http://localhost:5000${img}`;
                    } else {
                        imageUrl = `http://localhost:5000/${img}`;
                    }
                }
                
                this.cart.push({
                    productId: product._id,
                    name: product.name,
                    price: product.price,
                    image: imageUrl,
                    brand: product.brand || 'Steel Thread',
                    quantity: quantity
                });
            }

            this.saveCart();
            showAlert('Product added to cart!', 'success');
            return { success: true };
        } catch (error) {
            showAlert(error.message, 'error');
            return { success: false };
        }
    }

    removeItem(productId) {
        this.cart = this.cart.filter(item => item.productId !== productId);
        this.saveCart();
        showAlert('Item removed from cart', 'success');
    }

    updateQuantity(productId, change) {
        const item = this.cart.find(item => item.productId === productId);
        if (!item) return;

        const newQuantity = item.quantity + change;
        if (newQuantity < 1) {
            this.removeItem(productId);
            return;
        }

        item.quantity = newQuantity;
        this.saveCart();
    }

    getSubtotal() {
        return this.cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    }

    calculateTotals() {
        const subtotal = this.getSubtotal();
        const shipping = subtotal > 2000 ? 0 : 50;
        const tax = subtotal * 0.18;
        const total = subtotal + shipping + tax;
        
        return { subtotal, shipping, tax, total };
    }

    clearCart() {
        this.cart = [];
        this.saveCart();
    }
}

// Auth Management
class AuthManager {
    constructor() {
        this.tokenKey = 'steelthread_token';
        this.userKey = 'steelthread_user';
        this.token = localStorage.getItem(this.tokenKey);
        this.user = JSON.parse(localStorage.getItem(this.userKey) || 'null');
    }

    saveAuthData(token, user) {
        localStorage.setItem(this.tokenKey, token);
        localStorage.setItem(this.userKey, JSON.stringify(user));
        this.token = token;
        this.user = user;
        this.updateAuthUI();
    }

    clearAuthData() {
        localStorage.removeItem(this.tokenKey);
        localStorage.removeItem(this.userKey);
        this.token = null;
        this.user = null;
        this.updateAuthUI();
    }

    isAuthenticated() {
        return !!this.token && !!this.user;
    }

    updateAuthUI() {
        const userGreeting = document.getElementById('userGreeting');
        if (userGreeting) {
            userGreeting.textContent = this.isAuthenticated() ? `Hello, ${this.user.name}` : 'Hello, Guest';
        }
    }

    getAuthHeader() {
        return this.token ? { 'Authorization': `Bearer ${this.token}` } : {};
    }

    async login(email, password) {
        try {
            const response = await fetch(`${API_BASE}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });

            const result = await response.json();
            
            if (result.success) {
                this.saveAuthData(result.token, result.user);
                showAlert('Login successful!', 'success');
                return { success: true };
            } else {
                showAlert(result.message, 'error');
                return { success: false };
            }
        } catch (error) {
            showAlert('Login failed. Please try again.', 'error');
            return { success: false };
        }
    }

    async register(name, email, password) {
        try {
            const response = await fetch(`${API_BASE}/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, password })
            });

            const result = await response.json();
            
            if (result.success) {
                this.saveAuthData(result.token, result.user);
                showAlert('Registration successful!', 'success');
                return { success: true };
            } else {
                showAlert(result.message, 'error');
                return { success: false };
            }
        } catch (error) {
            showAlert('Registration failed. Please try again.', 'error');
            return { success: false };
        }
    }

    async adminLogin(username, password) {
        try {
            const response = await fetch(`${API_BASE}/admin/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            const result = await response.json();
            
            if (result.success) {
                const adminUser = { id: 'admin', name: 'Admin', email: 'admin@steelthread.com', role: 'admin' };
                this.saveAuthData(result.token, adminUser);
                showAlert('Admin login successful!', 'success');
                return { success: true };
            } else {
                showAlert(result.message, 'error');
                return { success: false };
            }
        } catch (error) {
            showAlert('Admin login failed. Please try again.', 'error');
            return { success: false };
        }
    }

    logout() {
        this.clearAuthData();
        showAlert('Logged out successfully', 'success');
        setTimeout(() => window.location.href = 'index.html', 1000);
    }
}

// Global Instances
window.cartManager = new CartManager();
window.authManager = new AuthManager();

// Common Event Handlers
// Buy Now function - adds to cart and redirects to cart page
async function buyNow(productId, event = null) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    
    try {
        console.log('Buy Now clicked for product:', productId);
        const result = await cartManager.addItem(productId, 1);
        if (result.success) {
            showAlert('Product added to cart! Redirecting to checkout...', 'success');
            // Redirect to cart page after short delay
            setTimeout(() => {
                window.location.href = 'cart.html';
            }, 500);
        } else {
            showAlert('Failed to add product to cart. Please try again.', 'error');
        }
    } catch (error) {
        console.error('Buy now error:', error);
        showAlert('Error processing purchase. Please try again.', 'error');
    }
}

async function addToCart(productId, event = null) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    
    try {
        console.log('Add to Cart clicked for product:', productId);
        const result = await cartManager.addItem(productId, 1);
        if (!result.success) {
            showAlert('Failed to add product to cart.', 'error');
        }
    } catch (error) {
        console.error('Add to cart error:', error);
        showAlert('Error adding product to cart. Please try again.', 'error');
    }
}

function searchProducts(event = null) {
    if (event) event.preventDefault();
    const searchTerm = document.getElementById('globalSearch')?.value.trim();
    if (searchTerm) {
        window.location.href = `products.html?search=${encodeURIComponent(searchTerm)}`;
    }
}

function updateQuantity(productId, change) {
    cartManager.updateQuantity(productId, change);
}

function removeFromCart(productId) {
    cartManager.removeItem(productId);
}

function logout() {
    authManager.logout();
}

// Page Specific Functions
function loadCartPage() {
    const cart = cartManager.cart;
    const emptyCart = document.getElementById('emptyCart');
    const cartWithItems = document.getElementById('cartWithItems');
    
    if (cart.length === 0) {
        if (emptyCart) emptyCart.style.display = 'block';
        if (cartWithItems) cartWithItems.style.display = 'none';
        return;
    }

    if (emptyCart) emptyCart.style.display = 'none';
    if (cartWithItems) cartWithItems.style.display = 'block';

    // Render cart items
    const container = document.getElementById('cartItemsContainer');
    if (container) {
        container.innerHTML = cart.map(item => `
            <div class="cart-item">
                <img src="${item.image}" alt="${item.name}" onerror="this.src='https://via.placeholder.com/100x100?text=No+Image'">
                <div class="cart-item-details">
                    <h4>${item.name}</h4>
                    <p class="item-brand">${item.brand}</p>
                    <p class="item-price">₹${item.price} each</p>
                </div>
                <div class="cart-item-quantity">
                    <button class="quantity-btn" onclick="updateQuantity('${item.productId}', -1)">-</button>
                    <span class="quantity">${item.quantity}</span>
                    <button class="quantity-btn" onclick="updateQuantity('${item.productId}', 1)">+</button>
                </div>
                <div class="cart-item-total">₹${(item.price * item.quantity).toFixed(2)}</div>
                <button class="btn btn-danger btn-small" onclick="removeFromCart('${item.productId}')">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `).join('');
    }

    // Update totals
    const totals = cartManager.calculateTotals();
    if (document.getElementById('subtotal')) document.getElementById('subtotal').textContent = `₹${totals.subtotal.toFixed(2)}`;
    if (document.getElementById('shipping')) document.getElementById('shipping').textContent = `₹${totals.shipping.toFixed(2)}`;
    if (document.getElementById('tax')) document.getElementById('tax').textContent = `₹${totals.tax.toFixed(2)}`;
    if (document.getElementById('totalAmount')) document.getElementById('totalAmount').textContent = `₹${totals.total.toFixed(2)}`;
}

async function loadProducts() {
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const category = urlParams.get('category');
        const search = urlParams.get('search');
        
        // Check if we're on index page - load featured products
        const isIndexPage = window.location.pathname.includes('index.html') || window.location.pathname === '/';
        
        let apiUrl = `${API_BASE}/products?`;
        if (isIndexPage) {
            apiUrl += `featured=true&limit=8&`;
        }
        if (category) apiUrl += `category=${category}&`;
        if (search) apiUrl += `search=${search}&`;
        
        console.log('Fetching products from:', apiUrl);
        const response = await fetch(apiUrl);
        const result = await response.json();
        console.log('Products response:', result);
        console.log('Products count:', result.data ? result.data.length : 0);

        const container = document.getElementById('productsContainer');
        if (!container) {
            console.error('Products container not found!');
            return;
        }

        if (result.success && result.data && result.data.length > 0) {
            container.innerHTML = result.data.map(product => {
                // Handle image URL - check if it's a full URL or relative path
                let imageUrl = 'https://via.placeholder.com/300x300?text=No+Image';
                if (product.images && product.images.length > 0) {
                    const img = product.images[0];
                    if (img.startsWith('http://') || img.startsWith('https://')) {
                        imageUrl = img;
                    } else if (img.startsWith('/')) {
                        imageUrl = `http://localhost:5000${img}`;
                    } else {
                        imageUrl = `http://localhost:5000/${img}`;
                    }
                }
                
                const description = product.description || 'Premium quality product';
                const shortDescription = description.length > 100 ? description.substring(0, 100) + '...' : description;
                const features = product.features && product.features.length > 0 
                    ? product.features.slice(0, 3).map(f => `<span class="feature-tag">${f}</span>`).join('')
                    : '';
                
                // Escape quotes in product name and description for onclick handlers
                const productId = product._id || product.id;
                const productName = (product.name || '').replace(/'/g, "\\'");
                
                return `
                <div class="product-card">
                    <div class="product-image-container">
                        <img src="${imageUrl}" alt="${productName}" 
                             onerror="this.src='https://via.placeholder.com/300x300?text=No+Image'"
                             class="product-image"
                             loading="lazy">
                        ${product.featured ? '<span class="featured-badge"><i class="fas fa-star"></i> Featured</span>' : ''}
                        ${product.trending ? '<span class="trending-badge"><i class="fas fa-fire"></i> Trending</span>' : ''}
                    </div>
                    <div class="product-info">
                        <h3>${productName}</h3>
                        <p class="brand">${product.brand || 'Steel Thread'} • ${product.category || 'Accessories'}</p>
                        <p class="product-description">${shortDescription}</p>
                        ${features ? `<div class="product-features">${features}</div>` : ''}
                        <div class="product-price">
                            <span class="current-price">₹${product.price || 0}</span>
                            ${product.originalPrice && product.originalPrice > product.price ? 
                                `<span class="original-price">₹${product.originalPrice}</span>
                                 <span class="discount">${Math.round((1 - product.price/product.originalPrice) * 100)}% OFF</span>` : ''}
                        </div>
                        ${product.stock > 0 ? 
                            `<p class="stock-info"><i class="fas fa-check-circle"></i> In Stock (${product.stock} available)</p>` :
                            `<p class="stock-info out-of-stock"><i class="fas fa-times-circle"></i> Out of Stock</p>`}
                        <div class="product-actions">
                            <button class="btn btn-primary btn-buy" onclick="buyNow('${productId}', event)" 
                                    ${!product.stock || product.stock === 0 ? 'disabled' : ''}>
                                <i class="fas fa-shopping-bag"></i> Buy Now
                            </button>
                            <button class="btn btn-outline btn-cart" onclick="addToCart('${productId}', event)"
                                    ${!product.stock || product.stock === 0 ? 'disabled' : ''}>
                                <i class="fas fa-cart-plus"></i> Add to Cart
                            </button>
                        </div>
                    </div>
                </div>
            `;
            }).join('');
        } else {
            const isEmpty = !result.data || result.data.length === 0;
            container.innerHTML = `
                <div class="empty-state" style="grid-column: 1 / -1; text-align: center; padding: 40px;">
                    <i class="fas fa-box-open" style="font-size: 48px; color: #ccc; margin-bottom: 20px;"></i>
                    <h3>No products found</h3>
                    <p>${isEmpty ? 'No products in database. Please seed the database first.' : 'Try adjusting your search or filters'}</p>
                    ${isEmpty ? 
                        `<p style="margin-top: 20px;">
                            <a href="/api/seed" target="_blank" style="color: #007bff; text-decoration: underline; font-size: 16px; font-weight: 600;">
                                <i class="fas fa-database"></i> Click here to seed products (Add 26 products)
                            </a>
                        </p>
                        <p style="margin-top: 10px; color: #7f8c8d; font-size: 14px;">
                            After clicking, refresh this page to see products
                        </p>` : ''}
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading products:', error);
        const container = document.getElementById('productsContainer');
        if (container) {
            container.innerHTML = `
                <div class="empty-state" style="grid-column: 1 / -1;">
                    <i class="fas fa-exclamation-triangle"></i>
                    <h3>Error loading products</h3>
                    <p>Please try again later</p>
                </div>
            `;
        }
    }
}

async function loadAdminProducts() {
    try {
        const token = authManager.token;
        if (!token) {
            showAlert('Please login as admin', 'error');
            return;
        }

        const response = await fetch(`${API_BASE}/admin/products`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const result = await response.json();

        const container = document.getElementById('adminProductsList');
        if (!container) return;

        if (result.success) {
            container.innerHTML = result.data.map(product => `
                <div class="product-card">
                    <img src="${product.images[0]}" alt="${product.name}" 
                         onerror="this.src='https://via.placeholder.com/300x300?text=No+Image'">
                    <h3>${product.name}</h3>
                    <p class="brand">${product.brand} • ${product.category}</p>
                    <div class="product-price">
                        <span class="current-price">₹${product.price}</span>
                        ${product.originalPrice > product.price ? 
                            `<span class="original-price">₹${product.originalPrice}</span>` : ''}
                    </div>
                    <p><small>Stock: ${product.stock} | SKU: ${product.sku}</small></p>
                    <div class="product-actions">
                        <button class="btn btn-small" onclick="editProduct('${product._id}')">
                            <i class="fas fa-edit"></i> Edit
                        </button>
                        <button class="btn btn-small btn-danger" onclick="deleteProduct('${product._id}')">
                            <i class="fas fa-trash"></i> Delete
                        </button>
                    </div>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Error loading admin products:', error);
    }
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', function() {
    // Update auth UI
    authManager.updateAuthUI();
    
    // Update cart count
    cartManager.updateCartCount();
    
    // Load page specific content
    if (document.getElementById('cartItemsContainer')) {
        loadCartPage();
    }
    
    if (document.getElementById('productsContainer')) {
        loadProducts();
    }

    if (document.getElementById('adminProductsList')) {
        loadAdminProducts();
    }
    
    // Add search event listener
    const searchInput = document.getElementById('globalSearch');
    if (searchInput) {
        searchInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') searchProducts(e);
        });
    }
});