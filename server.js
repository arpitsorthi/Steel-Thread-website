const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

// Check required environment variables
if (!process.env.JWT_SECRET) {
  console.warn('⚠️  WARNING: JWT_SECRET not found in .env file. Using default (not secure for production!)');
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'steelthread_secret_key_2024';
}

const app = express();

// Middleware
app.use(cors({
  origin: '*', // Allow all origins (for development)
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));

// Serve static files from frontend folder
app.use(express.static('frontend'));

// Serve frontend files with proper MIME types
app.use('/frontend', express.static('frontend'));

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
});

// Create uploads directory
if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}

// MongoDB Connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/steelthread';

mongoose.connect(MONGODB_URI, {
  serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
  socketTimeoutMS: 45000, // Close sockets after 45s of inactivity
})
  .then(() => {
    console.log('✅ MongoDB connected successfully');
    console.log(`📊 Database: ${mongoose.connection.name}`);
    console.log(`🔗 Connection URI: ${MONGODB_URI.replace(/\/\/.*@/, '//***:***@')}`); // Hide credentials if any
  })
  .catch((error) => {
    console.error('❌ MongoDB connection error:', error.message);
    console.error('Full error:', error);
    console.error('\n💡 Troubleshooting tips:');
    console.error('   1. Make sure MongoDB is running on your system');
    console.error('   2. Check if MongoDB is running on port 27017');
    console.error('   3. Try connecting with MongoDB Compass using: mongodb://localhost:27017');
    console.error('   4. If using a different port, update the connection string');
    console.error('   5. Restart MongoDB service if needed');
    // Don't exit - let server continue (might be temporary connection issue)
  });

// Connection event handlers
mongoose.connection.on('disconnected', () => {
  console.log('⚠️  MongoDB disconnected');
});

mongoose.connection.on('error', (error) => {
  console.error('❌ MongoDB error:', error);
});

// Database Models
const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true, select: false },
  phone: { type: String, default: '' },
  role: { type: String, default: 'user' },
  createdAt: { type: Date, default: Date.now }
});

const ProductSchema = new mongoose.Schema({
  name: { type: String, required: true },
  brand: { type: String, required: true },
  category: { type: String, required: true },
  price: { type: Number, required: true },
  originalPrice: { type: Number, required: true },
  stock: { type: Number, required: true },
  description: { type: String, required: true },
  features: [{ type: String }],
  images: [{ type: String }],
  sku: { type: String, unique: true },
  featured: { type: Boolean, default: false },
  trending: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

const OrderSchema = new mongoose.Schema({
  orderId: { type: String, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  products: [{
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    name: String,
    price: Number,
    quantity: Number,
    image: String
  }],
  totalAmount: { type: Number, required: true },
  shippingAddress: {
    name: String,
    address: String,
    city: String,
    state: String,
    pincode: String,
    phone: String
  },
  paymentMethod: { type: String, required: true },
  paymentStatus: { type: String, default: 'pending' },
  orderStatus: { type: String, default: 'processing' },
  createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);
const Product = mongoose.model('Product', ProductSchema);
const Order = mongoose.model('Order', OrderSchema);

// File Upload Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  },
  limits: { fileSize: 5 * 1024 * 1024 }
});

// Auth Middleware
const authMiddleware = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid token' });
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Token is not valid' });
  }
};

// Admin Middleware
const adminMiddleware = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Demo admin check
    if (decoded.id === 'admin' || decoded.email === 'admin@steelthread.com') {
      return next();
    }

    // Check database for admin role
    const user = await User.findById(decoded.id);
    if (user && user.role === 'admin') {
      req.user = user;
      return next();
    }

    return res.status(403).json({ success: false, message: 'Admin access required' });
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid admin token' });
  }
};

// ========== ROUTES ========== //

// API Info endpoint (for checking API status)
app.get('/api/info', (req, res) => {
  const dbStatus = mongoose.connection.readyState;
  const statusMessages = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  
  res.json({ 
    success: true, 
    message: 'Steel Thread API is running!',
    version: '1.0.0',
    database: statusMessages[dbStatus] || 'unknown',
    endpoints: {
      test: '/api/test',
      health: '/api/health',
      register: '/api/register',
      login: '/api/login',
      products: '/api/products',
      orders: '/api/orders'
    }
  });
});

// Serve frontend pages
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

// Serve other frontend pages
app.get('/index.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

app.get('/products.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'products.html'));
});

app.get('/auth.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'auth.html'));
});

app.get('/cart.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'cart.html'));
});

app.get('/user.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'user.html'));
});

app.get('/admin.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'admin.html'));
});

app.get('/about.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'about.html'));
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState;
  const statusMessages = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  
  res.json({
    success: dbStatus === 1,
    status: dbStatus === 1 ? 'ok' : 'error',
    database: statusMessages[dbStatus] || 'unknown',
    timestamp: new Date().toISOString()
  });
});

// Test endpoint
app.get('/api/test', (req, res) => {
  res.json({ success: true, message: 'Steel Thread API is running!' });
});

// Auth Routes
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = new User({ name, email, password: hashedPassword });
    await user.save();

    const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      token,
      user: { id: user._id, name: user.name, email: user.email, createdAt: user.createdAt }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ success: false, message: 'Server error during registration' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: { id: user._id, name: user.name, email: user.email, phone: user.phone, createdAt: user.createdAt }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Server error during login' });
  }
});

// Admin Login
app.post('/api/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (username === 'admin' && password === 'admin123') {
      const token = jwt.sign({ id: 'admin', email: 'admin@steelthread.com', isAdmin: true }, process.env.JWT_SECRET, { expiresIn: '1d' });

      res.json({ success: true, message: 'Admin login successful', token });
    } else {
      res.status(401).json({ success: false, message: 'Invalid admin credentials' });
    }
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ success: false, message: 'Server error during admin login' });
  }
});

// Product Routes
app.get('/api/products', async (req, res) => {
  try {
    const { page = 1, limit = 12, category, search, featured, trending, sort = 'newest', minPrice, maxPrice } = req.query;

    let query = {};
    
    if (category && category !== 'all') query.category = category;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { brand: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } }
      ];
    }
    if (featured === 'true') query.featured = true;
    if (trending === 'true') query.trending = true;
    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }

    let sortQuery = {};
    switch (sort) {
      case 'price-low': sortQuery = { price: 1 }; break;
      case 'price-high': sortQuery = { price: -1 }; break;
      case 'name': sortQuery = { name: 1 }; break;
      case 'featured': sortQuery = { featured: -1, createdAt: -1 }; break;
      default: sortQuery = { createdAt: -1 };
    }

    const products = await Product.find(query)
      .sort(sortQuery)
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Product.countDocuments(query);

    res.json({ success: true, data: products, pagination: { page: Number(page), pages: Math.ceil(total / limit), total } });
  } catch (error) {
    console.error('Products error:', error);
    res.status(500).json({ success: false, message: 'Error fetching products' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    res.json({ success: true, data: product });
  } catch (error) {
    console.error('Product error:', error);
    res.status(500).json({ success: false, message: 'Error fetching product' });
  }
});

// Order Routes
app.post('/api/orders', authMiddleware, async (req, res) => {
  try {
    const { products, shippingAddress, paymentMethod, totalAmount } = req.body;

    // Validate products and stock
    for (const item of products) {
      const product = await Product.findById(item.productId);
      if (!product) {
        return res.status(400).json({ success: false, message: `Product ${item.name} not found` });
      }
      if (product.stock < item.quantity) {
        return res.status(400).json({ success: false, message: `Insufficient stock for ${item.name}` });
      }
    }

    const orderId = 'ST' + Date.now() + Math.random().toString(36).substr(2, 5).toUpperCase();
    const order = new Order({ orderId, userId: req.user._id, products, shippingAddress, paymentMethod, totalAmount });
    await order.save();

    // Update product stock
    for (const item of products) {
      await Product.findByIdAndUpdate(item.productId, { $inc: { stock: -item.quantity } });
    }

    res.status(201).json({ success: true, message: 'Order created successfully', data: order });
  } catch (error) {
    console.error('Order error:', error);
    res.status(500).json({ success: false, message: 'Error creating order' });
  }
});

app.get('/api/orders', authMiddleware, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).populate('products.productId');
    res.json({ success: true, data: orders });
  } catch (error) {
    console.error('Orders error:', error);
    res.status(500).json({ success: false, message: 'Error fetching orders' });
  }
});

// ========== ADMIN ROUTES ========== //

// Admin Stats
app.get('/api/admin/stats', adminMiddleware, async (req, res) => {
  try {
    const totalProducts = await Product.countDocuments();
    const totalOrders = await Order.countDocuments();
    const totalUsers = await User.countDocuments();
    
    const revenueResult = await Order.aggregate([
      { $match: { orderStatus: { $ne: 'cancelled' } } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);
    
    const totalRevenue = revenueResult.length > 0 ? revenueResult[0].total : 0;

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentOrders = await Order.countDocuments({ createdAt: { $gte: sevenDaysAgo } });

    res.json({
      success: true,
      data: { totalProducts, totalOrders, totalUsers, totalRevenue, recentOrders }
    });
  } catch (error) {
    console.error('Admin stats error:', error);
    res.status(500).json({ success: false, message: 'Error fetching admin stats' });
  }
});

// Admin Products
app.get('/api/admin/products', adminMiddleware, async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 });
    res.json({ success: true, data: products });
  } catch (error) {
    console.error('Admin products error:', error);
    res.status(500).json({ success: false, message: 'Error fetching products' });
  }
});

app.post('/api/admin/products', adminMiddleware, upload.array('images', 5), async (req, res) => {
  try {
    const { name, brand, category, price, originalPrice, stock, description, features, featured, trending } = req.body;

    const sku = 'ST' + Date.now();
    const product = new Product({
      name, brand, category,
      price: Number(price),
      originalPrice: Number(originalPrice),
      stock: Number(stock),
      description,
      features: features ? features.split(',').map(f => f.trim()) : [],
      sku,
      featured: featured === 'true',
      trending: trending === 'true',
      images: req.files ? req.files.map(file => `/uploads/${file.filename}`) : []
    });

    await product.save();
    res.status(201).json({ success: true, message: 'Product created successfully', data: product });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ success: false, message: 'Error creating product' });
  }
});

app.put('/api/admin/products/:id', adminMiddleware, upload.array('images', 5), async (req, res) => {
  try {
    const updates = { ...req.body };
    if (updates.price) updates.price = Number(updates.price);
    if (updates.originalPrice) updates.originalPrice = Number(updates.originalPrice);
    if (updates.stock) updates.stock = Number(updates.stock);
    if (updates.features) updates.features = updates.features.split(',').map(f => f.trim());
    if (updates.featured) updates.featured = updates.featured === 'true';
    if (updates.trending) updates.trending = updates.trending === 'true';

    if (req.files && req.files.length > 0) {
      updates.images = req.files.map(file => `/uploads/${file.filename}`);
    }

    const product = await Product.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, message: 'Product updated successfully', data: product });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ success: false, message: 'Error updating product' });
  }
});

app.delete('/api/admin/products/:id', adminMiddleware, async (req, res) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    res.json({ success: true, message: 'Product deleted successfully' });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ success: false, message: 'Error deleting product' });
  }
});

// Admin Orders
app.get('/api/admin/orders', adminMiddleware, async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).populate('userId', 'name email');
    res.json({ success: true, data: orders });
  } catch (error) {
    console.error('Admin orders error:', error);
    res.status(500).json({ success: false, message: 'Error fetching orders' });
  }
});

app.put('/api/admin/orders/:id/status', adminMiddleware, async (req, res) => {
  try {
    const { status } = req.body;
    const order = await Order.findByIdAndUpdate(req.params.id, { orderStatus: status }, { new: true });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    res.json({ success: true, message: 'Order status updated successfully', data: order });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({ success: false, message: 'Error updating order status' });
  }
});

// Seed Data (POST and GET for easy access)
app.post('/api/seed', async (req, res) => {
  try {
    await Product.deleteMany({});
    
    const sampleProducts = [
      // WATCHES
      {
        name: "Classic Leather Strap Watch",
        brand: "TimeMaster",
        category: "Watches",
        price: 2499,
        originalPrice: 3499,
        stock: 50,
        description: "Elegant leather watch with premium finish and classic design perfect for everyday wear",
        features: ["Water Resistant", "Leather Strap", "Quartz Movement", "Date Display"],
        sku: "STW001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=500"]
      },
      {
        name: "Sport Digital Watch",
        brand: "FitTime",
        category: "Watches",
        price: 1899,
        originalPrice: 2799,
        stock: 40,
        description: "Modern digital sports watch with multiple features and durable build",
        features: ["Water Resistant", "Digital Display", "Stopwatch", "Backlight"],
        sku: "STW002",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500"]
      },
      {
        name: "Luxury Metal Watch",
        brand: "EliteTime",
        category: "Watches",
        price: 4999,
        originalPrice: 6999,
        stock: 25,
        description: "Premium metal watch with sophisticated design and precision movement",
        features: ["Stainless Steel", "Automatic Movement", "Sapphire Crystal", "Water Resistant"],
        sku: "STW003",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1434056886845-dac89ffe9b56?w=500"]
      },
      {
        name: "Minimalist Black Watch",
        brand: "SimpleTime",
        category: "Watches",
        price: 1599,
        originalPrice: 2299,
        stock: 60,
        description: "Sleek minimalist watch with black dial and leather strap",
        features: ["Minimalist Design", "Leather Strap", "Quartz Movement", "Elegant"],
        sku: "STW004",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=500"]
      },
      
      // BELTS
      {
        name: "Genuine Leather Belt",
        brand: "LeatherCraft",
        category: "Belts",
        price: 1299,
        originalPrice: 1999,
        stock: 75,
        description: "Premium genuine leather belt with classic buckle design",
        features: ["Genuine Leather", "Adjustable Size", "Classic Buckle", "Durable"],
        sku: "STB001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1624222247344-550fb60583fd?w=500"]
      },
      {
        name: "Formal Black Leather Belt",
        brand: "FormalWear",
        category: "Belts",
        price: 1499,
        originalPrice: 2199,
        stock: 55,
        description: "Elegant black leather belt perfect for formal occasions and office wear",
        features: ["Black Leather", "Formal Design", "Silver Buckle", "Premium Quality"],
        sku: "STB002",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?w=500"]
      },
      {
        name: "Casual Brown Leather Belt",
        brand: "CasualStyle",
        category: "Belts",
        price: 1099,
        originalPrice: 1699,
        stock: 65,
        description: "Stylish brown leather belt for casual everyday wear",
        features: ["Brown Leather", "Casual Design", "Brass Buckle", "Comfortable"],
        sku: "STB003",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1624222247344-550fb60583fd?w=500"]
      },
      {
        name: "Reversible Leather Belt",
        brand: "Versatile",
        category: "Belts",
        price: 1799,
        originalPrice: 2499,
        stock: 45,
        description: "Two-in-one reversible belt with black and brown sides",
        features: ["Reversible Design", "Two Colors", "Premium Leather", "Versatile"],
        sku: "STB004",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1624222247344-550fb60583fd?w=500"]
      },
      
      // CAPS
      {
        name: "Classic Baseball Cap",
        brand: "SportCap",
        category: "Caps",
        price: 599,
        originalPrice: 999,
        stock: 100,
        description: "Classic baseball cap with adjustable strap and premium quality",
        features: ["Adjustable", "Cotton Material", "Classic Design", "Comfortable"],
        sku: "STC001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=500"]
      },
      {
        name: "Flat Cap Snapback",
        brand: "UrbanStyle",
        category: "Caps",
        price: 799,
        originalPrice: 1299,
        stock: 80,
        description: "Trendy flat cap with snapback closure and modern design",
        features: ["Snapback Closure", "Modern Design", "Comfortable Fit", "Stylish"],
        sku: "STC002",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=500"]
      },
      {
        name: "Beanie Winter Cap",
        brand: "WinterWear",
        category: "Caps",
        price: 499,
        originalPrice: 799,
        stock: 90,
        description: "Warm and cozy beanie cap perfect for winter season",
        features: ["Warm Material", "Stretchable", "Comfortable", "Winter Essential"],
        sku: "STC003",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1571068316344-75bc76f77890?w=500"]
      },
      {
        name: "Premium Trucker Cap",
        brand: "VintageStyle",
        category: "Caps",
        price: 699,
        originalPrice: 1199,
        stock: 70,
        description: "Vintage-style trucker cap with mesh back and premium front panel",
        features: ["Mesh Back", "Vintage Design", "Breathable", "Stylish"],
        sku: "STC004",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=500"]
      },
      
      // CHAINS
      {
        name: "Silver Chain Necklace",
        brand: "MetalCraft",
        category: "Chains",
        price: 1999,
        originalPrice: 2999,
        stock: 40,
        description: "Elegant silver chain necklace with classic link design",
        features: ["925 Silver", "Classic Link", "Adjustable Length", "Premium Quality"],
        sku: "STCH001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      {
        name: "Gold Plated Chain",
        brand: "LuxuryGold",
        category: "Chains",
        price: 2499,
        originalPrice: 3499,
        stock: 35,
        description: "Premium gold-plated chain with sophisticated design",
        features: ["Gold Plated", "Premium Finish", "Durable", "Elegant"],
        sku: "STCH002",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      {
        name: "Cuban Link Chain",
        brand: "BoldStyle",
        category: "Chains",
        price: 2999,
        originalPrice: 4499,
        stock: 30,
        description: "Bold Cuban link chain with thick links and premium finish",
        features: ["Thick Links", "Bold Design", "Premium Material", "Statement Piece"],
        sku: "STCH003",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      {
        name: "Minimalist Thin Chain",
        brand: "SimpleElegance",
        category: "Chains",
        price: 1499,
        originalPrice: 2299,
        stock: 50,
        description: "Delicate thin chain perfect for everyday wear and layering",
        features: ["Thin Design", "Minimalist", "Versatile", "Everyday Wear"],
        sku: "STCH004",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      
      // RINGS
      {
        name: "Silver Signet Ring",
        brand: "RingCraft",
        category: "Rings",
        price: 1299,
        originalPrice: 1999,
        stock: 60,
        description: "Classic silver signet ring with engraved design",
        features: ["925 Silver", "Engraved Design", "Adjustable Size", "Classic Style"],
        sku: "STR001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Tungsten Carbide Ring",
        brand: "DurableRings",
        category: "Rings",
        price: 1799,
        originalPrice: 2599,
        stock: 45,
        description: "Durable tungsten carbide ring with scratch-resistant finish",
        features: ["Tungsten Carbide", "Scratch Resistant", "Durable", "Modern Design"],
        sku: "STR002",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Gold Plated Band Ring",
        brand: "ElegantRings",
        category: "Rings",
        price: 999,
        originalPrice: 1499,
        stock: 70,
        description: "Simple and elegant gold-plated band ring for everyday wear",
        features: ["Gold Plated", "Simple Design", "Comfortable", "Versatile"],
        sku: "STR003",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Black Titanium Ring",
        brand: "ModernRings",
        category: "Rings",
        price: 2199,
        originalPrice: 3299,
        stock: 40,
        description: "Modern black titanium ring with sleek finish and contemporary design",
        features: ["Titanium Material", "Black Finish", "Modern Design", "Lightweight"],
        sku: "STR004",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      
      // OTHER ACCESSORIES
      {
        name: "Leather Wallet",
        brand: "LeatherCraft",
        category: "Wallets",
        price: 1299,
        originalPrice: 1999,
        stock: 75,
        description: "Genuine leather wallet with multiple card slots and cash compartment",
        features: ["Genuine Leather", "Multiple Card Slots", "RFID Protection", "Slim Design"],
        sku: "STWAL001",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1627123424574-724758594e93?w=500"]
      },
      {
        name: "Aviator Sunglasses",
        brand: "SunStyle",
        category: "Sunglasses",
        price: 1799,
        originalPrice: 2499,
        stock: 50,
        description: "Classic aviator sunglasses with UV protection and polarized lenses",
        features: ["UV400 Protection", "Polarized Lenses", "Metal Frame", "Classic Design"],
        sku: "STS001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=500"]
      },
      {
        name: "Leather Bracelet",
        brand: "BraceletCraft",
        category: "Bracelets",
        price: 799,
        originalPrice: 1299,
        stock: 85,
        description: "Stylish leather bracelet with metal accents",
        features: ["Genuine Leather", "Metal Accents", "Adjustable", "Casual Style"],
        sku: "STBR001",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=500"]
      },
      {
        name: "Metal Cufflinks",
        brand: "FormalAccessories",
        category: "Cufflinks",
        price: 899,
        originalPrice: 1499,
        stock: 60,
        description: "Elegant metal cufflinks perfect for formal occasions",
        features: ["Metal Material", "Formal Design", "Easy to Use", "Premium Finish"],
        sku: "STCF001",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Leather Keychain",
        brand: "KeyCraft",
        category: "Keychains",
        price: 299,
        originalPrice: 499,
        stock: 120,
        description: "Premium leather keychain with metal ring",
        features: ["Genuine Leather", "Durable", "Compact", "Practical"],
        sku: "STKC001",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Pocket Square Set",
        brand: "FormalWear",
        category: "Accessories",
        price: 599,
        originalPrice: 999,
        stock: 70,
        description: "Set of elegant pocket squares for formal occasions",
        features: ["Set of 3", "Premium Fabric", "Various Colors", "Formal Essential"],
        sku: "STPS001",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      }
    ];

    await Product.insertMany(sampleProducts);
    res.json({ success: true, message: `${sampleProducts.length} men's accessories products seeded successfully` });
  } catch (error) {
    console.error('Seed error:', error);
    res.status(500).json({ success: false, message: 'Error seeding data' });
  }
});

// GET endpoint for easy seeding from browser
app.get('/api/seed', async (req, res) => {
  try {
    await Product.deleteMany({});
    
    const sampleProducts = [
      // WATCHES
      {
        name: "Classic Leather Strap Watch",
        brand: "TimeMaster",
        category: "Watches",
        price: 2499,
        originalPrice: 3499,
        stock: 50,
        description: "Elegant leather watch with premium finish and classic design perfect for everyday wear",
        features: ["Water Resistant", "Leather Strap", "Quartz Movement", "Date Display"],
        sku: "STW001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=500"]
      },
      {
        name: "Sport Digital Watch",
        brand: "FitTime",
        category: "Watches",
        price: 1899,
        originalPrice: 2799,
        stock: 40,
        description: "Modern digital sports watch with multiple features and durable build",
        features: ["Water Resistant", "Digital Display", "Stopwatch", "Backlight"],
        sku: "STW002",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500"]
      },
      {
        name: "Luxury Metal Watch",
        brand: "EliteTime",
        category: "Watches",
        price: 4999,
        originalPrice: 6999,
        stock: 25,
        description: "Premium metal watch with sophisticated design and precision movement",
        features: ["Stainless Steel", "Automatic Movement", "Sapphire Crystal", "Water Resistant"],
        sku: "STW003",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1434056886845-dac89ffe9b56?w=500"]
      },
      {
        name: "Minimalist Black Watch",
        brand: "SimpleTime",
        category: "Watches",
        price: 1599,
        originalPrice: 2299,
        stock: 60,
        description: "Sleek minimalist watch with black dial and leather strap",
        features: ["Minimalist Design", "Leather Strap", "Quartz Movement", "Elegant"],
        sku: "STW004",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=500"]
      },
      
      // BELTS
      {
        name: "Genuine Leather Belt",
        brand: "LeatherCraft",
        category: "Belts",
        price: 1299,
        originalPrice: 1999,
        stock: 75,
        description: "Premium genuine leather belt with classic buckle design",
        features: ["Genuine Leather", "Adjustable Size", "Classic Buckle", "Durable"],
        sku: "STB001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1624222247344-550fb60583fd?w=500"]
      },
      {
        name: "Formal Black Leather Belt",
        brand: "FormalWear",
        category: "Belts",
        price: 1499,
        originalPrice: 2199,
        stock: 55,
        description: "Elegant black leather belt perfect for formal occasions and office wear",
        features: ["Black Leather", "Formal Design", "Silver Buckle", "Premium Quality"],
        sku: "STB002",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?w=500"]
      },
      {
        name: "Casual Brown Leather Belt",
        brand: "CasualStyle",
        category: "Belts",
        price: 1099,
        originalPrice: 1699,
        stock: 65,
        description: "Stylish brown leather belt for casual everyday wear",
        features: ["Brown Leather", "Casual Design", "Brass Buckle", "Comfortable"],
        sku: "STB003",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1624222247344-550fb60583fd?w=500"]
      },
      {
        name: "Reversible Leather Belt",
        brand: "Versatile",
        category: "Belts",
        price: 1799,
        originalPrice: 2499,
        stock: 45,
        description: "Two-in-one reversible belt with black and brown sides",
        features: ["Reversible Design", "Two Colors", "Premium Leather", "Versatile"],
        sku: "STB004",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1624222247344-550fb60583fd?w=500"]
      },
      
      // CAPS
      {
        name: "Classic Baseball Cap",
        brand: "SportCap",
        category: "Caps",
        price: 599,
        originalPrice: 999,
        stock: 100,
        description: "Classic baseball cap with adjustable strap and premium quality",
        features: ["Adjustable", "Cotton Material", "Classic Design", "Comfortable"],
        sku: "STC001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=500"]
      },
      {
        name: "Flat Cap Snapback",
        brand: "UrbanStyle",
        category: "Caps",
        price: 799,
        originalPrice: 1299,
        stock: 80,
        description: "Trendy flat cap with snapback closure and modern design",
        features: ["Snapback Closure", "Modern Design", "Comfortable Fit", "Stylish"],
        sku: "STC002",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=500"]
      },
      {
        name: "Beanie Winter Cap",
        brand: "WinterWear",
        category: "Caps",
        price: 499,
        originalPrice: 799,
        stock: 90,
        description: "Warm and cozy beanie cap perfect for winter season",
        features: ["Warm Material", "Stretchable", "Comfortable", "Winter Essential"],
        sku: "STC003",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1571068316344-75bc76f77890?w=500"]
      },
      {
        name: "Premium Trucker Cap",
        brand: "VintageStyle",
        category: "Caps",
        price: 699,
        originalPrice: 1199,
        stock: 70,
        description: "Vintage-style trucker cap with mesh back and premium front panel",
        features: ["Mesh Back", "Vintage Design", "Breathable", "Stylish"],
        sku: "STC004",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=500"]
      },
      
      // CHAINS
      {
        name: "Silver Chain Necklace",
        brand: "MetalCraft",
        category: "Chains",
        price: 1999,
        originalPrice: 2999,
        stock: 40,
        description: "Elegant silver chain necklace with classic link design",
        features: ["925 Silver", "Classic Link", "Adjustable Length", "Premium Quality"],
        sku: "STCH001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      {
        name: "Gold Plated Chain",
        brand: "LuxuryGold",
        category: "Chains",
        price: 2499,
        originalPrice: 3499,
        stock: 35,
        description: "Premium gold-plated chain with sophisticated design",
        features: ["Gold Plated", "Premium Finish", "Durable", "Elegant"],
        sku: "STCH002",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      {
        name: "Cuban Link Chain",
        brand: "BoldStyle",
        category: "Chains",
        price: 2999,
        originalPrice: 4499,
        stock: 30,
        description: "Bold Cuban link chain with thick links and premium finish",
        features: ["Thick Links", "Bold Design", "Premium Material", "Statement Piece"],
        sku: "STCH003",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      {
        name: "Minimalist Thin Chain",
        brand: "SimpleElegance",
        category: "Chains",
        price: 1499,
        originalPrice: 2299,
        stock: 50,
        description: "Delicate thin chain perfect for everyday wear and layering",
        features: ["Thin Design", "Minimalist", "Versatile", "Everyday Wear"],
        sku: "STCH004",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1611591437281-8bf2e3005243?w=500"]
      },
      
      // RINGS
      {
        name: "Silver Signet Ring",
        brand: "RingCraft",
        category: "Rings",
        price: 1299,
        originalPrice: 1999,
        stock: 60,
        description: "Classic silver signet ring with engraved design",
        features: ["925 Silver", "Engraved Design", "Adjustable Size", "Classic Style"],
        sku: "STR001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Tungsten Carbide Ring",
        brand: "DurableRings",
        category: "Rings",
        price: 1799,
        originalPrice: 2599,
        stock: 45,
        description: "Durable tungsten carbide ring with scratch-resistant finish",
        features: ["Tungsten Carbide", "Scratch Resistant", "Durable", "Modern Design"],
        sku: "STR002",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Gold Plated Band Ring",
        brand: "ElegantRings",
        category: "Rings",
        price: 999,
        originalPrice: 1499,
        stock: 70,
        description: "Simple and elegant gold-plated band ring for everyday wear",
        features: ["Gold Plated", "Simple Design", "Comfortable", "Versatile"],
        sku: "STR003",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Black Titanium Ring",
        brand: "ModernRings",
        category: "Rings",
        price: 2199,
        originalPrice: 3299,
        stock: 40,
        description: "Modern black titanium ring with sleek finish and contemporary design",
        features: ["Titanium Material", "Black Finish", "Modern Design", "Lightweight"],
        sku: "STR004",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      
      // OTHER ACCESSORIES
      {
        name: "Leather Wallet",
        brand: "LeatherCraft",
        category: "Wallets",
        price: 1299,
        originalPrice: 1999,
        stock: 75,
        description: "Genuine leather wallet with multiple card slots and cash compartment",
        features: ["Genuine Leather", "Multiple Card Slots", "RFID Protection", "Slim Design"],
        sku: "STWAL001",
        featured: true,
        trending: false,
        images: ["https://images.unsplash.com/photo-1627123424574-724758594e93?w=500"]
      },
      {
        name: "Aviator Sunglasses",
        brand: "SunStyle",
        category: "Sunglasses",
        price: 1799,
        originalPrice: 2499,
        stock: 50,
        description: "Classic aviator sunglasses with UV protection and polarized lenses",
        features: ["UV400 Protection", "Polarized Lenses", "Metal Frame", "Classic Design"],
        sku: "STS001",
        featured: true,
        trending: true,
        images: ["https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=500"]
      },
      {
        name: "Leather Bracelet",
        brand: "BraceletCraft",
        category: "Bracelets",
        price: 799,
        originalPrice: 1299,
        stock: 85,
        description: "Stylish leather bracelet with metal accents",
        features: ["Genuine Leather", "Metal Accents", "Adjustable", "Casual Style"],
        sku: "STBR001",
        featured: false,
        trending: true,
        images: ["https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=500"]
      },
      {
        name: "Metal Cufflinks",
        brand: "FormalAccessories",
        category: "Cufflinks",
        price: 899,
        originalPrice: 1499,
        stock: 60,
        description: "Elegant metal cufflinks perfect for formal occasions",
        features: ["Metal Material", "Formal Design", "Easy to Use", "Premium Finish"],
        sku: "STCF001",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Leather Keychain",
        brand: "KeyCraft",
        category: "Keychains",
        price: 299,
        originalPrice: 499,
        stock: 120,
        description: "Premium leather keychain with metal ring",
        features: ["Genuine Leather", "Durable", "Compact", "Practical"],
        sku: "STKC001",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      },
      {
        name: "Pocket Square Set",
        brand: "FormalWear",
        category: "Accessories",
        price: 599,
        originalPrice: 999,
        stock: 70,
        description: "Set of elegant pocket squares for formal occasions",
        features: ["Set of 3", "Premium Fabric", "Various Colors", "Formal Essential"],
        sku: "STPS001",
        featured: false,
        trending: false,
        images: ["https://images.unsplash.com/photo-1603561596112-0a13231d250e?w=500"]
      }
    ];

    await Product.insertMany(sampleProducts);
    res.json({ success: true, message: `${sampleProducts.length} men's accessories products seeded successfully` });
  } catch (error) {
    console.error('Seed error:', error);
    res.status(500).json({ success: false, message: 'Error seeding data' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`API URL: http://localhost:${PORT}/api`);
});