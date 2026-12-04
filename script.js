
 javascript
// Course data
const courses = [
    {
        id: 1,
        title: "Масса и сила — 12 недель",
        description: "Комплексная программа набора мышечной массы с прогрессивной перегрузкой",
        price: 4990,
        category: "training",
        emoji: "💪"
    },
    {
        id: 2,
        title: "Жиросжигание Pro",
        description: "8-недельная программа для рельефа с кардио и силовыми",
        price: 3490,
        category: "training",
        emoji: "🔥"
    },
    {
        id: 3,
        title: "Питание для роста мышц",
        description: "Полный курс по макронутриентам, планированию рациона и рецептам",
        price: 2990,
        category: "nutrition",
        emoji: "🥗"
    },
    {
        id: 4,
        title: "Домашние тренировки",
        description: "Эффективные тренировки без тренажёров — только вес тела",
        price: 1990,
        category: "training",
        emoji: "🏠"
    },
    {
        id: 5,
        title: "Психология достижений",
        description: "Формирование привычек, мотивация, работа с целями",
        price: 2490,
        category: "mindset",
        emoji: "🧠"
    },
    {
        id: 6,
        title: "Кето и низкоуглеводка",
        description: "Научный подход к кетогенной диете с планами питания",
        price: 2990,
        category: "nutrition",
        emoji: "🥑"
    },
    {
        id: 7,
        title: "Функциональный тренинг",
        description: "Развитие силы, выносливости и координации для жизни",
        price: 3990,
        category: "training",
        emoji: "⚡"
    },
    {
        id: 8,
        title: "Менталитет чемпиона",
        description: "Преодоление плато, работа с неудачами, пиковая производительность",
        price: 3490,
        category: "mindset",
        emoji: "🏆"
    }
];

// Cart state
let cart = [];

// Elements
const coursesGrid = document.getElementById('coursesGrid');
const cartBtn = document.getElementById('cartBtn');
const cartSidebar = document.getElementById('cartSidebar');
const closeCart = document.getElementById('closeCart');
const overlay = document.getElementById('overlay');
const cartCount = document.getElementById('cartCount');
const cartItems = document.getElementById('cartItems');
const totalAmount = document.getElementById('totalAmount');
const checkoutBtn = document.getElementById('checkoutBtn');
const filterTabs = document.querySelectorAll('.tab');

// Initialize
renderCourses('all');
setupEventListeners();

// Render courses
function renderCourses(filter) {
    const filtered = filter === 'all' 
        ? courses 
        : courses.filter(c => c.category === filter);

    coursesGrid.innerHTML = filtered.map(course =>  
        <div class="course-card">
            <div class="course-image">
                <span style="font-size: 64px;">「{course.emoji}</span>
            </div>
            <div class="course-content">
                <div class="course-meta">
                    <span class="course-tag">」{getCategoryLabel(course.category)}</span>
                </div>
                <h3 class="course-title">「{course.title}</h3>
                <p class="course-description">」{course.description}</p>
                <div class="course-footer">
                    <div class="course-price">
                        「{course.price.toLocaleString('ru-RU')} <small listeners to new buttons
    document.querySelectorAll('.add-to-cart-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const courseId = parseInt(btn.dataset.id);
            toggleCart(courseId);
        });
    });
}

// Get category label
function getCategoryLabel(category) {
    const labels = {
        training: 'Тренировки',
        nutrition: 'Питание',
        mindset: 'Mindset'
    };
    return labels[category] || category;
}

// Check if course is in cart
function isInCart(courseId) {
    return cart.some(item => item.id === courseId);
}

// Toggle cart
function toggleCart(courseId) {
    const course = courses.find(c => c.id === courseId);
    
    if (isInCart(courseId)) {
        cart = cart.filter(item => item.id !== courseId);
    } else {
        cart.push(course);
    }
    
    updateCart();
    renderCourses(getCurrentFilter());
}

// Update cart display
function updateCart() {
    cartCount.textContent = cart.length;
    
    if (cart.length === 0) {
        cartItems.innerHTML = '<div class="empty-cart"><p>Корзина пуста</p></div>';
        checkoutBtn.disabled = true;
    } else {
        cartItems.innerHTML = cart.map(item =>  
            <div class="cart-item">
                <div class="cart-item-header">
                    <span class="cart-item-title">」{item.title}</span>
                    <button class="remove-btn" data-id="「{item.id}">✕</button>
                </div>
                <div class="cart-item-price">」{item.price.toLocaleString('ru-RU')} ₽</div>
            </div>
         ).join('');
        
        checkoutBtn.disabled = false;
        
        // Add remove listeners
        document.querySelectorAll('.remove-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                toggleCart(parseInt(btn.dataset.id));
            });
        });
    }
    
    const total = cart.reduce((sum, item) => sum + item.price, 0);
    totalAmount.textContent =  「{total.toLocaleString('ru-RU')} ₽ ;
}

// Get current filter
function getCurrentFilter() {
    const activeTab = document.querySelector('.tab.active');
    return activeTab.dataset.filter;
}

// Setup event listeners
function setupEventListeners() {
    // Cart toggle
    cartBtn.addEventListener('click', () => {
        cartSidebar.classList.add('open');
        overlay.classList.add('active');
    });

    closeCart.addEventListener('click', closeCartSidebar);
    overlay.addEventListener('click', closeCartSidebar);

    // Filter tabs
    filterTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filterTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            renderCourses(tab.dataset.filter);
        });
    });

    // Checkout
    checkoutBtn.addEventListener('click', () => {
        alert( Оформление заказа на сумму 」{totalAmount.textContent}\n\nЗдесь подключишь свой Telegram бот для оплаты );
    });
}

// Close cart sidebar
function closeCartSidebar() {
    cartSidebar.classList.remove('open');
    overlay.classList.remove('active');
}
