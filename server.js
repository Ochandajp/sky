const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// CONFIG
// ============================================================

const MONGODB_URI = 'mongodb+srv://financedep_db_user:TGT8a98Z2c7rXBLQ@mzeeali.ihkmuqz.mongodb.net/?appName=MZEEALI';
const JWT_SECRET = 'mzeeali_jewelry_secret_key_2024';

cloudinary.config({
    cloud_name: 'b0cqi6gt',
    api_key: '136972384912831',
    api_secret: 'hTuXwP_viBI1HPJwkc09BqYSmSE'
});

console.log('🔑 JWT_SECRET:', JWT_SECRET ? '✅ Set' : '❌ Missing');
console.log('📦 MongoDB URI:', MONGODB_URI ? '✅ Set' : '❌ Missing');

// ============================================================
// MIDDLEWARE
// ============================================================

app.use(cors({ origin: '*', credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ===== STATIC FILE SERVING =====
app.use(express.static(__dirname));

// ===== ROUTES FOR PAGES =====
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

// ===== FALLBACK FOR ANY .html FILE =====
app.use((req, res, next) => {
    if (req.path.endsWith('.html')) {
        res.sendFile(path.join(__dirname, req.path));
    } else {
        next();
    }
});

// ===== MULTER CONFIG =====
const storage = multer.memoryStorage();
const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        const videoTypes = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];
        const allowed = [...imageTypes, ...videoTypes];
        if (allowed.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only images and videos are allowed.'));
        }
    }
});

// ============================================================
// DATABASE CONNECTION
// ============================================================
mongoose.connect(MONGODB_URI)
    .then(() => console.log('✅ MongoDB connected'))
    .catch(err => console.error('❌ DB error:', err));

// ============================================================
// MODELS
// ============================================================

// -------- USER MODEL --------
const UserSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phoneNumber: { type: String, required: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', UserSchema);

// -------- PRODUCT MODEL --------
const ProductSchema = new mongoose.Schema({
    name: { type: String, required: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    images: { type: [String], required: true },
    mainCategory: {
        type: String,
        required: true,
        enum: ['new-releases', 'womens', 'mens', 'gold-diamond', 'customized']
    },
    subCategory: {
        type: String,
        required: true,
        enum: ['earrings', 'chains', 'pendants', 'rings', 'custom-grillz']
    },
    isTrending: { type: Boolean, default: false },
    isIcedOut: { type: Boolean, default: false },
    isNewRelease: { type: Boolean, default: false },
    isCustomGrillz: { type: Boolean, default: false },
    showOnIndex: { type: Boolean, default: true },
    stock: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});
const Product = mongoose.model('Product', ProductSchema);

// -------- VIDEO MODEL --------
const VideoSchema = new mongoose.Schema({
    title: { type: String, required: true },
    url: { type: String, required: true },
    publicId: { type: String },
    isActive: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now }
});
const Video = mongoose.model('Video', VideoSchema);

// -------- CART MODEL --------
const CartSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: [{
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
        quantity: { type: Number, required: true, min: 1, default: 1 },
        price: { type: Number, required: true }
    }],
    totalPrice: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});
const Cart = mongoose.model('Cart', CartSchema);

// -------- ORDER MODEL (UPDATED FOR M-PESA) --------
const OrderSchema = new mongoose.Schema({
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    customerPhone: { type: String, required: true },
    address: { type: String, required: true },
    items: [{
        productId: { type: String },
        name: String,
        price: Number,
        quantity: Number,
        image: String
    }],
    subtotal: { type: Number, required: true },
    shipping: { type: Number, default: 0 },
    total: { type: Number, required: true },
    paymentMethod: { type: String, default: 'M-Pesa' },
    paymentNumber: { type: String, default: '0710377947' },
    status: { type: String, enum: ['pending', 'processing', 'completed', 'cancelled'], default: 'pending' },
    createdAt: { type: Date, default: Date.now }
});
const Order = mongoose.model('Order', OrderSchema);

// ============================================================
// AUTH HELPERS
// ============================================================

function generateToken(user) {
    return jwt.sign(
        { id: user._id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '7d' }
    );
}

function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'No token provided' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ message: 'Token expired' });
        }
        return res.status(401).json({ message: 'Invalid token' });
    }
}

function adminOnly(req, res, next) {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({ message: 'Admin access required' });
    }
    next();
}

// ============================================================
// CLOUDINARY UPLOAD
// ============================================================

function uploadToCloudinary(buffer, folder = 'mzeeali', resourceType = 'auto') {
    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
            { folder, resource_type: resourceType },
            (error, result) => {
                if (error) {
                    console.error('❌ Cloudinary upload error:', error);
                    reject(error);
                } else {
                    console.log('✅ Cloudinary upload success:', result.secure_url);
                    resolve(result.secure_url);
                }
            }
        );
        uploadStream.write(buffer);
        uploadStream.end();
    });
}

// ============================================================
// API ROUTES
// ============================================================

// -------- AUTH --------
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, phoneNumber, password } = req.body;
        if (!name || !email || !phoneNumber || !password) {
            return res.status(400).json({ message: 'All fields required' });
        }
        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) return res.status(400).json({ message: 'User already exists' });
        const hashed = await bcrypt.hash(password, 10);
        const user = new User({
            name,
            email: email.toLowerCase(),
            phoneNumber,
            password: hashed
        });
        await user.save();
        const token = generateToken(user);
        res.status(201).json({
            message: 'User registered',
            token,
            user: { id: user._id, name, email: user.email, phoneNumber, role: user.role }
        });
    } catch (err) {
        console.error('Registration error:', err);
        res.status(500).json({ message: 'Registration error: ' + err.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password required' });
        }
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) return res.status(401).json({ message: 'Invalid credentials' });
        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return res.status(401).json({ message: 'Invalid credentials' });
        const token = generateToken(user);
        res.json({
            message: 'Login successful',
            token,
            user: { id: user._id, name: user.name, email: user.email, phoneNumber: user.phoneNumber, role: user.role }
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ message: 'Login error: ' + err.message });
    }
});

// -------- PRODUCTS --------
app.get('/api/products', async (req, res) => {
    try {
        const { mainCategory, subCategory, trending, iced, newRelease, grillz } = req.query;
        let filter = {};
        if (mainCategory) filter.mainCategory = mainCategory;
        if (subCategory) filter.subCategory = subCategory;
        if (trending === 'true') filter.isTrending = true;
        if (iced === 'true') filter.isIcedOut = true;
        if (newRelease === 'true') filter.isNewRelease = true;
        if (grillz === 'true') filter.isCustomGrillz = true;

        const products = await Product.find(filter).sort({ createdAt: -1 });
        res.json(products);
    } catch (err) {
        console.error('Fetch products error:', err);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});

app.get('/api/products/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'Invalid product ID format' });
        }
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found' });
        res.json(product);
    } catch (err) {
        console.error('Fetch product error:', err);
        res.status(500).json({ message: 'Failed to fetch product' });
    }
});

app.post('/api/products', verifyToken, adminOnly, upload.array('images', 2), async (req, res) => {
    try {
        const { name, description, price, mainCategory, subCategory, isTrending, isIcedOut, isNewRelease, isCustomGrillz, showOnIndex, stock } = req.body;

        if (!name || !price || !mainCategory || !subCategory) {
            return res.status(400).json({ message: 'Name, price, main category, and sub category are required' });
        }

        let imageUrls = [];
        if (req.files && req.files.length > 0) {
            for (const file of req.files) {
                try {
                    const url = await uploadToCloudinary(file.buffer, 'mzeeali/products', 'image');
                    imageUrls.push(url);
                } catch (err) {
                    console.error('Cloudinary upload failed:', err);
                }
            }
        }

        if (imageUrls.length === 0) {
            imageUrls.push(`https://via.placeholder.com/400x400/1a1a1a/d4af37?text=${encodeURIComponent(name)}`);
        }

        const product = new Product({
            name,
            description: description || '',
            price: Number(price),
            images: imageUrls,
            mainCategory,
            subCategory,
            isTrending: isTrending === 'true' || isTrending === true,
            isIcedOut: isIcedOut === 'true' || isIcedOut === true,
            isNewRelease: isNewRelease === 'true' || isNewRelease === true,
            isCustomGrillz: isCustomGrillz === 'true' || isCustomGrillz === true,
            showOnIndex: showOnIndex !== 'false' && showOnIndex !== false,
            stock: Number(stock) || 0
        });
        await product.save();
        res.status(201).json({ message: 'Product added', product });
    } catch (err) {
        console.error('Add product error:', err);
        res.status(500).json({ message: 'Failed to add product: ' + err.message });
    }
});

app.put('/api/products/:id', verifyToken, adminOnly, upload.array('images', 2), async (req, res) => {
    try {
        const { name, description, price, mainCategory, subCategory, isTrending, isIcedOut, isNewRelease, isCustomGrillz, showOnIndex, stock } = req.body;
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found' });

        let imageUrls = product.images;
        if (req.files && req.files.length > 0) {
            imageUrls = [];
            for (const file of req.files) {
                try {
                    const url = await uploadToCloudinary(file.buffer, 'mzeeali/products', 'image');
                    imageUrls.push(url);
                } catch (err) {
                    console.error('Cloudinary upload failed:', err);
                }
            }
            if (imageUrls.length === 0) imageUrls = product.images;
        }

        product.name = name || product.name;
        product.description = description !== undefined ? description : product.description;
        product.price = price ? Number(price) : product.price;
        product.images = imageUrls;
        product.mainCategory = mainCategory || product.mainCategory;
        product.subCategory = subCategory || product.subCategory;
        product.isTrending = isTrending === 'true' || isTrending === true;
        product.isIcedOut = isIcedOut === 'true' || isIcedOut === true;
        product.isNewRelease = isNewRelease === 'true' || isNewRelease === true;
        product.isCustomGrillz = isCustomGrillz === 'true' || isCustomGrillz === true;
        product.showOnIndex = showOnIndex !== 'false' && showOnIndex !== false;
        product.stock = stock ? Number(stock) : product.stock;
        product.updatedAt = Date.now();

        await product.save();
        res.json({ message: 'Product updated', product });
    } catch (err) {
        console.error('Update product error:', err);
        res.status(500).json({ message: 'Failed to update product: ' + err.message });
    }
});

app.delete('/api/products/:id', verifyToken, adminOnly, async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found' });
        await product.deleteOne();
        res.json({ message: 'Product deleted' });
    } catch (err) {
        console.error('Delete product error:', err);
        res.status(500).json({ message: 'Failed to delete product: ' + err.message });
    }
});

// -------- VIDEOS --------
app.get('/api/videos', async (req, res) => {
    try {
        const videos = await Video.find({ isActive: true }).sort({ displayOrder: 1 }).limit(4);
        res.json(videos);
    } catch (err) {
        console.error('Fetch videos error:', err);
        res.status(500).json({ message: 'Failed to fetch videos' });
    }
});

app.post('/api/videos', verifyToken, adminOnly, upload.single('video'), async (req, res) => {
    try {
        const { title, displayOrder } = req.body;
        if (!title || !req.file) {
            return res.status(400).json({ message: 'Title and video file required' });
        }

        const count = await Video.countDocuments();
        if (count >= 4) {
            return res.status(400).json({ message: 'Maximum 4 videos allowed' });
        }

        let videoUrl;
        let publicId;
        try {
            const result = await new Promise((resolve, reject) => {
                const uploadStream = cloudinary.uploader.upload_stream(
                    { folder: 'mzeeali/videos', resource_type: 'video' },
                    (error, result) => {
                        if (error) reject(error);
                        else resolve(result);
                    }
                );
                uploadStream.write(req.file.buffer);
                uploadStream.end();
            });
            videoUrl = result.secure_url;
            publicId = result.public_id;
        } catch (err) {
            console.error('Cloudinary video upload failed:', err);
            return res.status(500).json({ message: 'Failed to upload video' });
        }

        const video = new Video({
            title,
            url: videoUrl,
            publicId,
            displayOrder: Number(displayOrder) || 0
        });
        await video.save();
        res.status(201).json({ message: 'Video added', video });
    } catch (err) {
        console.error('Add video error:', err);
        res.status(500).json({ message: 'Failed to add video: ' + err.message });
    }
});

app.delete('/api/videos/:id', verifyToken, adminOnly, async (req, res) => {
    try {
        const video = await Video.findById(req.params.id);
        if (!video) return res.status(404).json({ message: 'Video not found' });
        if (video.publicId) {
            try {
                await cloudinary.uploader.destroy(video.publicId, { resource_type: 'video' });
            } catch (err) {
                console.error('Cloudinary delete error:', err);
            }
        }
        await video.deleteOne();
        res.json({ message: 'Video deleted' });
    } catch (err) {
        console.error('Delete video error:', err);
        res.status(500).json({ message: 'Failed to delete video: ' + err.message });
    }
});

// -------- USERS --------
app.get('/api/users', verifyToken, adminOnly, async (req, res) => {
    try {
        const users = await User.find().select('-password').sort({ createdAt: -1 });
        res.json(users);
    } catch (err) {
        console.error('Fetch users error:', err);
        res.status(500).json({ message: 'Failed to fetch users' });
    }
});

app.put('/api/users/:id/role', verifyToken, adminOnly, async (req, res) => {
    try {
        const { role } = req.body;
        if (!role || !['user', 'admin'].includes(role)) {
            return res.status(400).json({ message: 'Invalid role' });
        }
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });
        if (user._id.toString() === req.user.id) {
            return res.status(403).json({ message: 'Cannot change your own role' });
        }
        user.role = role;
        await user.save();
        res.json({ message: 'User role updated', user: { id: user._id, name: user.name, email: user.email, role: user.role } });
    } catch (err) {
        console.error('Update role error:', err);
        res.status(500).json({ message: 'Failed to update user role' });
    }
});

// -------- CART --------
app.get('/api/cart', verifyToken, async (req, res) => {
    try {
        let cart = await Cart.findOne({ userId: req.user.id }).populate('items.productId');
        if (!cart) {
            cart = new Cart({ userId: req.user.id, items: [], totalPrice: 0 });
            await cart.save();
        }
        res.json(cart);
    } catch (err) {
        console.error('Fetch cart error:', err);
        res.status(500).json({ message: 'Failed to fetch cart' });
    }
});

app.post('/api/cart', verifyToken, async (req, res) => {
    try {
        const { productId, quantity } = req.body;
        if (!productId || !quantity || quantity < 1) {
            return res.status(400).json({ message: 'Product ID and valid quantity required' });
        }

        const product = await Product.findById(productId);
        if (!product) return res.status(404).json({ message: 'Product not found' });

        let cart = await Cart.findOne({ userId: req.user.id });
        if (!cart) {
            cart = new Cart({ userId: req.user.id, items: [], totalPrice: 0 });
        }

        const existingItem = cart.items.find(item => item.productId.toString() === productId);
        if (existingItem) {
            existingItem.quantity += quantity;
        } else {
            cart.items.push({
                productId: productId,
                quantity: quantity,
                price: product.price
            });
        }

        cart.totalPrice = cart.items.reduce((total, item) => total + (item.price * item.quantity), 0);
        await cart.save();
        res.json({ message: 'Item added to cart', cart });
    } catch (err) {
        console.error('Add to cart error:', err);
        res.status(500).json({ message: 'Failed to add to cart: ' + err.message });
    }
});

app.put('/api/cart/:productId', verifyToken, async (req, res) => {
    try {
        const { quantity } = req.body;
        if (!quantity || quantity < 0) {
            return res.status(400).json({ message: 'Valid quantity required' });
        }

        const cart = await Cart.findOne({ userId: req.user.id });
        if (!cart) return res.status(404).json({ message: 'Cart not found' });

        const itemIndex = cart.items.findIndex(item => item.productId.toString() === req.params.productId);
        if (itemIndex === -1) return res.status(404).json({ message: 'Item not in cart' });

        if (quantity === 0) {
            cart.items.splice(itemIndex, 1);
        } else {
            cart.items[itemIndex].quantity = quantity;
        }

        cart.totalPrice = cart.items.reduce((total, item) => total + (item.price * item.quantity), 0);
        await cart.save();
        res.json({ message: 'Cart updated', cart });
    } catch (err) {
        console.error('Update cart error:', err);
        res.status(500).json({ message: 'Failed to update cart: ' + err.message });
    }
});

app.delete('/api/cart/:productId', verifyToken, async (req, res) => {
    try {
        const cart = await Cart.findOne({ userId: req.user.id });
        if (!cart) return res.status(404).json({ message: 'Cart not found' });

        cart.items = cart.items.filter(item => item.productId.toString() !== req.params.productId);
        cart.totalPrice = cart.items.reduce((total, item) => total + (item.price * item.quantity), 0);
        await cart.save();
        res.json({ message: 'Item removed from cart', cart });
    } catch (err) {
        console.error('Remove from cart error:', err);
        res.status(500).json({ message: 'Failed to remove from cart: ' + err.message });
    }
});

// ============================================================
// ORDERS - UPDATED WITH FULL DETAILS
// ============================================================

// -------- CREATE ORDER (Guest Checkout) --------
app.post('/api/orders', async (req, res) => {
    try {
        const { 
            customerName, 
            customerEmail, 
            customerPhone, 
            address, 
            items, 
            subtotal, 
            shipping, 
            total, 
            paymentMethod 
        } = req.body;
        
        if (!customerName || !customerEmail || !customerPhone || !address || !items || !total) {
            return res.status(400).json({ message: 'All fields are required' });
        }

        const order = new Order({
            customerName,
            customerEmail,
            customerPhone,
            address,
            items,
            subtotal: subtotal || 0,
            shipping: shipping || 0,
            total,
            paymentMethod: paymentMethod || 'M-Pesa',
            paymentNumber: '0710377947',
            status: 'pending'
        });
        await order.save();
        res.status(201).json({ 
            message: 'Order placed successfully!', 
            order,
            paymentDetails: {
                method: 'M-Pesa',
                number: '0710377947',
                amount: total
            }
        });
    } catch (err) {
        console.error('Create order error:', err);
        res.status(500).json({ message: 'Failed to place order: ' + err.message });
    }
});

// -------- GET ALL ORDERS (Admin Only) --------
app.get('/api/orders', verifyToken, adminOnly, async (req, res) => {
    try {
        const orders = await Order.find().sort({ createdAt: -1 });
        res.json(orders);
    } catch (err) {
        console.error('Fetch orders error:', err);
        res.status(500).json({ message: 'Failed to fetch orders' });
    }
});

// -------- DELETE ORDER (Admin Only) --------
app.delete('/api/orders/:id', verifyToken, adminOnly, async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });
        await order.deleteOne();
        res.json({ message: 'Order deleted successfully' });
    } catch (err) {
        console.error('Delete order error:', err);
        res.status(500).json({ message: 'Failed to delete order: ' + err.message });
    }
});

// ============================================================
// ERROR HANDLER
// ============================================================
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        console.error('❌ Multer error:', err);
        return res.status(400).json({ message: err.message });
    }
    next(err);
});

// ============================================================
// START SERVER
// ============================================================
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`🌐 Home: http://localhost:${PORT}/`);
    console.log(`🔐 Admin: http://localhost:${PORT}/admin`);
});