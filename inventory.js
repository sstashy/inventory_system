// ok so this is basically an inventory management system i made
// its got products categories suppliers and all that good stuff
// honestly took me way longer than it shouldve but whatever it works now

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

// these are like the default settings idk you can change em if you want
const CONFIG = {
    dataFile: 'inventory_data.json',
    lowStockThreshold: 10,
    maxHistoryEntries: 1000,
    currencySymbol: '$',
    backupEnabled: true
}

// just some helper functions nothing fancy
const utils = {
    // generates random ids cause i was too lazy to install uuid
    generateId: () => {
        return crypto.randomBytes(4).toString('hex')
    },

    // formats money stuff so it looks nice
    formatCurrency: (amount) => {
        return `${CONFIG.currencySymbol}${amount.toFixed(2)}`
    },

    // gets current timestamp as a string
    getTimestamp: () => {
        return new Date().toISOString()
    },

    // deep clones objects cause js is weird with references
    deepClone: (obj) => {
        return JSON.parse(JSON.stringify(obj))
    },

    // validates that required fields exist in an object
    validateRequired: (obj, fields) => {
        const missing = fields.filter(f => obj[f] === undefined || obj[f] === null)
        if (missing.length > 0) {
            throw new Error(`yo youre missing these fields: ${missing.join(', ')}`)
        }
        return true
    }
}

// this class handles all the product stuff
class Product {
    constructor(data) {
        // make sure we got the important stuff
        utils.validateRequired(data, ['name', 'sku', 'price', 'quantity'])

        this.id = data.id || utils.generateId()
        this.name = data.name
        this.sku = data.sku
        this.description = data.description || ''
        this.price = parseFloat(data.price)
        this.cost = parseFloat(data.cost) || 0
        this.quantity = parseInt(data.quantity)
        this.categoryId = data.categoryId || null
        this.supplierId = data.supplierId || null
        this.reorderPoint = data.reorderPoint || CONFIG.lowStockThreshold
        this.location = data.location || ''
        this.tags = data.tags || []
        this.createdAt = data.createdAt || utils.getTimestamp()
        this.updatedAt = utils.getTimestamp()
        this.isActive = data.isActive !== false
    }

    // checks if we need to order more of this thing
    needsReorder() {
        return this.quantity <= this.reorderPoint
    }

    // calculates profit margin as a percentage
    getProfitMargin() {
        if (this.cost === 0) return 100
        return ((this.price - this.cost) / this.price) * 100
    }

    // gets total value of this product in stock
    getTotalValue() {
        return this.quantity * this.price
    }

    // converts to plain object for saving
    toJSON() {
        return {
            id: this.id,
            name: this.name,
            sku: this.sku,
            description: this.description,
            price: this.price,
            cost: this.cost,
            quantity: this.quantity,
            categoryId: this.categoryId,
            supplierId: this.supplierId,
            reorderPoint: this.reorderPoint,
            location: this.location,
            tags: this.tags,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            isActive: this.isActive
        }
    }
}

// categories are pretty simple just name and description really
class Category {
    constructor(data) {
        utils.validateRequired(data, ['name'])

        this.id = data.id || utils.generateId()
        this.name = data.name
        this.description = data.description || ''
        this.parentId = data.parentId || null
        this.createdAt = data.createdAt || utils.getTimestamp()
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            description: this.description,
            parentId: this.parentId,
            createdAt: this.createdAt
        }
    }
}

// supplier info for when we need to restock
class Supplier {
    constructor(data) {
        utils.validateRequired(data, ['name'])

        this.id = data.id || utils.generateId()
        this.name = data.name
        this.contactName = data.contactName || ''
        this.email = data.email || ''
        this.phone = data.phone || ''
        this.address = data.address || ''
        this.notes = data.notes || ''
        this.createdAt = data.createdAt || utils.getTimestamp()
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            contactName: this.contactName,
            email: this.email,
            phone: this.phone,
            address: this.address,
            notes: this.notes,
            createdAt: this.createdAt
        }
    }
}

// keeps track of stock changes so we know what happened and when
class StockTransaction {
    constructor(data) {
        utils.validateRequired(data, ['productId', 'type', 'quantity'])

        this.id = data.id || utils.generateId()
        this.productId = data.productId
        this.type = data.type // can be 'in' 'out' 'adjustment' or 'return'
        this.quantity = parseInt(data.quantity)
        this.previousQuantity = data.previousQuantity || 0
        this.newQuantity = data.newQuantity || 0
        this.reason = data.reason || ''
        this.reference = data.reference || ''
        this.performedBy = data.performedBy || 'system'
        this.timestamp = data.timestamp || utils.getTimestamp()
    }

    toJSON() {
        return {
            id: this.id,
            productId: this.productId,
            type: this.type,
            quantity: this.quantity,
            previousQuantity: this.previousQuantity,
            newQuantity: this.newQuantity,
            reason: this.reason,
            reference: this.reference,
            performedBy: this.performedBy,
            timestamp: this.timestamp
        }
    }
}

// this is where all the magic happens basically the main brain of the whole thing
class InventoryManager {
    constructor(dataPath = null) {
        this.dataPath = dataPath || path.join(__dirname, CONFIG.dataFile)
        this.products = new Map()
        this.categories = new Map()
        this.suppliers = new Map()
        this.transactions = []
        this.listeners = new Map()

        this._loadData()
    }

    // tries to load existing data from file
    _loadData() {
        try {
            if (fs.existsSync(this.dataPath)) {
                const rawData = fs.readFileSync(this.dataPath, 'utf8')
                const data = JSON.parse(rawData)

                // load products
                if (data.products) {
                    data.products.forEach(p => {
                        this.products.set(p.id, new Product(p))
                    })
                }

                // load categories
                if (data.categories) {
                    data.categories.forEach(c => {
                        this.categories.set(c.id, new Category(c))
                    })
                }

                // load suppliers
                if (data.suppliers) {
                    data.suppliers.forEach(s => {
                        this.suppliers.set(s.id, new Supplier(s))
                    })
                }

                // load transaction history
                if (data.transactions) {
                    this.transactions = data.transactions.map(t => new StockTransaction(t))
                }

                console.log(`loaded ${this.products.size} products ${this.categories.size} categories and ${this.suppliers.size} suppliers`)
            }
        } catch (err) {
            // if something goes wrong just start fresh i guess
            console.log('couldnt load data starting fresh:', err.message)
        }
    }

    // saves everything to the json file
    _saveData() {
        try {
            const data = {
                products: Array.from(this.products.values()).map(p => p.toJSON()),
                categories: Array.from(this.categories.values()).map(c => c.toJSON()),
                suppliers: Array.from(this.suppliers.values()).map(s => s.toJSON()),
                transactions: this.transactions.slice(-CONFIG.maxHistoryEntries).map(t => t.toJSON()),
                savedAt: utils.getTimestamp()
            }

            // make backup before overwriting if backups are on
            if (CONFIG.backupEnabled && fs.existsSync(this.dataPath)) {
                const backupPath = this.dataPath.replace('.json', `_backup_${Date.now()}.json`)
                fs.copyFileSync(this.dataPath, backupPath)
            }

            fs.writeFileSync(this.dataPath, JSON.stringify(data, null, 2))
            return true
        } catch (err) {
            console.error('failed to save data:', err.message)
            return false
        }
    }

    // event system for when stuff changes
    on(event, callback) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, [])
        }
        this.listeners.get(event).push(callback)
    }

    _emit(event, data) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).forEach(cb => cb(data))
        }
    }

    // ============================================
    // PRODUCT METHODS
    // ============================================

    // adds a new product to inventory
    addProduct(productData) {
        // check if sku already exists cause that would be bad
        const existingSku = Array.from(this.products.values()).find(p => p.sku === productData.sku)
        if (existingSku) {
            throw new Error(`sku ${productData.sku} already exists dummy`)
        }

        const product = new Product(productData)
        this.products.set(product.id, product)

        // record the initial stock
        if (product.quantity > 0) {
            this._recordTransaction({
                productId: product.id,
                type: 'in',
                quantity: product.quantity,
                previousQuantity: 0,
                newQuantity: product.quantity,
                reason: 'initial stock'
            })
        }

        this._saveData()
        this._emit('productAdded', product)
        return product
    }

    // gets a product by id
    getProduct(id) {
        return this.products.get(id) || null
    }

    // finds product by sku which is probably more useful honestly
    getProductBySku(sku) {
        return Array.from(this.products.values()).find(p => p.sku === sku) || null
    }

    // updates product info
    updateProduct(id, updates) {
        const product = this.products.get(id)
        if (!product) {
            throw new Error(`product ${id} not found`)
        }

        // dont let them change the id or sku cause that would mess things up
        const safeUpdates = { ...updates }
        delete safeUpdates.id
        delete safeUpdates.sku
        delete safeUpdates.createdAt

        Object.assign(product, safeUpdates)
        product.updatedAt = utils.getTimestamp()

        this._saveData()
        this._emit('productUpdated', product)
        return product
    }

    // removes a product completely
    deleteProduct(id) {
        const product = this.products.get(id)
        if (!product) {
            throw new Error(`product ${id} not found`)
        }

        this.products.delete(id)
        this._saveData()
        this._emit('productDeleted', { id, product })
        return true
    }

    // gets all products optionally filtered
    getAllProducts(filters = {}) {
        let products = Array.from(this.products.values())

        // filter by category if specified
        if (filters.categoryId) {
            products = products.filter(p => p.categoryId === filters.categoryId)
        }

        // filter by supplier
        if (filters.supplierId) {
            products = products.filter(p => p.supplierId === filters.supplierId)
        }

        // filter by active status
        if (filters.isActive !== undefined) {
            products = products.filter(p => p.isActive === filters.isActive)
        }

        // filter by low stock
        if (filters.lowStock) {
            products = products.filter(p => p.needsReorder())
        }

        // search by name or sku
        if (filters.search) {
            const searchLower = filters.search.toLowerCase()
            products = products.filter(p =>
                p.name.toLowerCase().includes(searchLower) ||
                p.sku.toLowerCase().includes(searchLower)
            )
        }

        // sort if requested
        if (filters.sortBy) {
            const sortField = filters.sortBy
            const sortDir = filters.sortDir === 'desc' ? -1 : 1
            products.sort((a, b) => {
                if (a[sortField] < b[sortField]) return -1 * sortDir
                if (a[sortField] > b[sortField]) return 1 * sortDir
                return 0
            })
        }

        return products
    }

    // ============================================
    // STOCK MANAGEMENT
    // ============================================

    // adds stock to a product
    addStock(productId, quantity, reason = '', reference = '', performedBy = 'system') {
        const product = this.products.get(productId)
        if (!product) {
            throw new Error(`product ${productId} not found`)
        }

        if (quantity <= 0) {
            throw new Error('quantity must be positive use removeStock for negatives')
        }

        const previousQuantity = product.quantity
        product.quantity += quantity
        product.updatedAt = utils.getTimestamp()

        this._recordTransaction({
            productId,
            type: 'in',
            quantity,
            previousQuantity,
            newQuantity: product.quantity,
            reason,
            reference,
            performedBy
        })

        this._saveData()
        this._emit('stockAdded', { product, quantity, newQuantity: product.quantity })

        return product
    }

    // removes stock from a product
    removeStock(productId, quantity, reason = '', reference = '', performedBy = 'system') {
        const product = this.products.get(productId)
        if (!product) {
            throw new Error(`product ${productId} not found`)
        }

        if (quantity <= 0) {
            throw new Error('quantity must be positive')
        }

        if (product.quantity < quantity) {
            throw new Error(`not enough stock only have ${product.quantity} but tried to remove ${quantity}`)
        }

        const previousQuantity = product.quantity
        product.quantity -= quantity
        product.updatedAt = utils.getTimestamp()

        this._recordTransaction({
            productId,
            type: 'out',
            quantity,
            previousQuantity,
            newQuantity: product.quantity,
            reason,
            reference,
            performedBy
        })

        this._saveData()
        this._emit('stockRemoved', { product, quantity, newQuantity: product.quantity })

        // warn if stock is low now
        if (product.needsReorder()) {
            this._emit('lowStock', product)
        }

        return product
    }

    // sets stock to exact amount good for inventory counts
    adjustStock(productId, newQuantity, reason = 'inventory adjustment', performedBy = 'system') {
        const product = this.products.get(productId)
        if (!product) {
            throw new Error(`product ${productId} not found`)
        }

        if (newQuantity < 0) {
            throw new Error('quantity cant be negative')
        }

        const previousQuantity = product.quantity
        product.quantity = newQuantity
        product.updatedAt = utils.getTimestamp()

        this._recordTransaction({
            productId,
            type: 'adjustment',
            quantity: Math.abs(newQuantity - previousQuantity),
            previousQuantity,
            newQuantity,
            reason,
            performedBy
        })

        this._saveData()
        this._emit('stockAdjusted', { product, previousQuantity, newQuantity })

        return product
    }

    // handles returned items
    processReturn(productId, quantity, reason = '', reference = '') {
        return this.addStock(productId, quantity, `return: ${reason}`, reference, 'return_system')
    }

    // records a transaction in history
    _recordTransaction(data) {
        const transaction = new StockTransaction(data)
        this.transactions.push(transaction)

        // trim history if its getting too long
        if (this.transactions.length > CONFIG.maxHistoryEntries * 1.5) {
            this.transactions = this.transactions.slice(-CONFIG.maxHistoryEntries)
        }

        return transaction
    }

    // gets transaction history for a product
    getTransactionHistory(productId = null, limit = 50) {
        let transactions = this.transactions

        if (productId) {
            transactions = transactions.filter(t => t.productId === productId)
        }

        return transactions.slice(-limit).reverse()
    }

    // ============================================
    // CATEGORY METHODS
    // ============================================

    addCategory(categoryData) {
        const category = new Category(categoryData)
        this.categories.set(category.id, category)
        this._saveData()
        return category
    }

    getCategory(id) {
        return this.categories.get(id) || null
    }

    updateCategory(id, updates) {
        const category = this.categories.get(id)
        if (!category) {
            throw new Error(`category ${id} not found`)
        }

        delete updates.id
        delete updates.createdAt
        Object.assign(category, updates)

        this._saveData()
        return category
    }

    deleteCategory(id) {
        // unlink products from this category first
        this.products.forEach(product => {
            if (product.categoryId === id) {
                product.categoryId = null
            }
        })

        this.categories.delete(id)
        this._saveData()
        return true
    }

    getAllCategories() {
        return Array.from(this.categories.values())
    }

    // gets category with all its subcategories
    getCategoryTree(parentId = null) {
        const categories = Array.from(this.categories.values())
            .filter(c => c.parentId === parentId)

        return categories.map(cat => ({
            ...cat.toJSON(),
            children: this.getCategoryTree(cat.id)
        }))
    }

    // ============================================
    // SUPPLIER METHODS
    // ============================================

    addSupplier(supplierData) {
        const supplier = new Supplier(supplierData)
        this.suppliers.set(supplier.id, supplier)
        this._saveData()
        return supplier
    }

    getSupplier(id) {
        return this.suppliers.get(id) || null
    }

    updateSupplier(id, updates) {
        const supplier = this.suppliers.get(id)
        if (!supplier) {
            throw new Error(`supplier ${id} not found`)
        }

        delete updates.id
        delete updates.createdAt
        Object.assign(supplier, updates)

        this._saveData()
        return supplier
    }

    deleteSupplier(id) {
        // unlink products from this supplier
        this.products.forEach(product => {
            if (product.supplierId === id) {
                product.supplierId = null
            }
        })

        this.suppliers.delete(id)
        this._saveData()
        return true
    }

    getAllSuppliers() {
        return Array.from(this.suppliers.values())
    }

    // gets all products from a specific supplier
    getSupplierProducts(supplierId) {
        return Array.from(this.products.values())
            .filter(p => p.supplierId === supplierId)
    }

    // ============================================
    // REPORTS AND ANALYTICS
    // ============================================

    // gets overall inventory stats
    getInventorySummary() {
        const products = Array.from(this.products.values())
        const activeProducts = products.filter(p => p.isActive)

        const totalValue = activeProducts.reduce((sum, p) => sum + p.getTotalValue(), 0)
        const totalCost = activeProducts.reduce((sum, p) => sum + (p.quantity * p.cost), 0)
        const totalItems = activeProducts.reduce((sum, p) => sum + p.quantity, 0)
        const lowStockCount = activeProducts.filter(p => p.needsReorder()).length
        const outOfStockCount = activeProducts.filter(p => p.quantity === 0).length

        return {
            totalProducts: activeProducts.length,
            totalItems,
            totalValue,
            totalCost,
            potentialProfit: totalValue - totalCost,
            lowStockCount,
            outOfStockCount,
            averageMargin: activeProducts.length > 0
                ? activeProducts.reduce((sum, p) => sum + p.getProfitMargin(), 0) / activeProducts.length
                : 0
        }
    }

    // gets products that need reordering
    getLowStockReport() {
        return Array.from(this.products.values())
            .filter(p => p.isActive && p.needsReorder())
            .map(p => ({
                id: p.id,
                name: p.name,
                sku: p.sku,
                currentStock: p.quantity,
                reorderPoint: p.reorderPoint,
                supplierId: p.supplierId,
                supplier: p.supplierId ? this.getSupplier(p.supplierId) : null
            }))
            .sort((a, b) => a.currentStock - b.currentStock)
    }

    // gets value breakdown by category
    getValueByCategory() {
        const result = {}

        this.products.forEach(product => {
            if (!product.isActive) return

            const categoryId = product.categoryId || 'uncategorized'
            const category = product.categoryId ? this.getCategory(product.categoryId) : null
            const categoryName = category ? category.name : 'Uncategorized'

            if (!result[categoryId]) {
                result[categoryId] = {
                    categoryId,
                    categoryName,
                    productCount: 0,
                    totalValue: 0,
                    totalItems: 0
                }
            }

            result[categoryId].productCount++
            result[categoryId].totalValue += product.getTotalValue()
            result[categoryId].totalItems += product.quantity
        })

        return Object.values(result).sort((a, b) => b.totalValue - a.totalValue)
    }

    // analyzes stock movement over time
    getStockMovementReport(days = 30) {
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - days)

        const movements = this.transactions
            .filter(t => new Date(t.timestamp) >= cutoff)
            .reduce((acc, t) => {
                if (!acc[t.productId]) {
                    const product = this.getProduct(t.productId)
                    acc[t.productId] = {
                        productId: t.productId,
                        productName: product ? product.name : 'deleted product',
                        inbound: 0,
                        outbound: 0,
                        adjustments: 0
                    }
                }

                if (t.type === 'in' || t.type === 'return') {
                    acc[t.productId].inbound += t.quantity
                } else if (t.type === 'out') {
                    acc[t.productId].outbound += t.quantity
                } else {
                    acc[t.productId].adjustments++
                }

                return acc
            }, {})

        return Object.values(movements)
            .sort((a, b) => (b.inbound + b.outbound) - (a.inbound + a.outbound))
    }

    // finds top selling products based on outbound transactions
    getTopMovingProducts(limit = 10) {
        const movements = {}

        this.transactions
            .filter(t => t.type === 'out')
            .forEach(t => {
                movements[t.productId] = (movements[t.productId] || 0) + t.quantity
            })

        return Object.entries(movements)
            .map(([productId, quantity]) => {
                const product = this.getProduct(productId)
                return {
                    productId,
                    productName: product ? product.name : 'deleted',
                    sku: product ? product.sku : 'n/a',
                    totalSold: quantity
                }
            })
            .sort((a, b) => b.totalSold - a.totalSold)
            .slice(0, limit)
    }

    // dead stock that hasnt moved in a while
    getDeadStock(days = 90) {
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - days)

        // get products that had any movement
        const activeProducts = new Set(
            this.transactions
                .filter(t => new Date(t.timestamp) >= cutoff)
                .map(t => t.productId)
        )

        return Array.from(this.products.values())
            .filter(p => p.isActive && p.quantity > 0 && !activeProducts.has(p.id))
            .map(p => ({
                id: p.id,
                name: p.name,
                sku: p.sku,
                quantity: p.quantity,
                value: p.getTotalValue(),
                lastActivity: this._getLastActivity(p.id)
            }))
            .sort((a, b) => b.value - a.value)
    }

    // helper to find last transaction date for a product
    _getLastActivity(productId) {
        const transactions = this.transactions
            .filter(t => t.productId === productId)
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))

        return transactions.length > 0 ? transactions[0].timestamp : null
    }

    // ============================================
    // IMPORT AND EXPORT
    // ============================================

    // exports products to csv format
    exportToCsv() {
        const headers = ['id', 'sku', 'name', 'description', 'price', 'cost', 'quantity', 'category', 'supplier', 'location', 'tags']
        const rows = [headers.join(',')]

        this.products.forEach(product => {
            const category = product.categoryId ? this.getCategory(product.categoryId) : null
            const supplier = product.supplierId ? this.getSupplier(product.supplierId) : null

            const row = [
                product.id,
                product.sku,
                `"${product.name.replace(/"/g, '""')}"`,
                `"${product.description.replace(/"/g, '""')}"`,
                product.price,
                product.cost,
                product.quantity,
                category ? `"${category.name}"` : '',
                supplier ? `"${supplier.name}"` : '',
                `"${product.location}"`,
                `"${product.tags.join(';')}"`
            ]
            rows.push(row.join(','))
        })

        return rows.join('\n')
    }

    // imports products from csv data
    importFromCsv(csvData) {
        const lines = csvData.split('\n').filter(l => l.trim())
        if (lines.length < 2) {
            throw new Error('csv needs at least a header row and one data row')
        }

        // skip header and parse rows
        const imported = []
        const errors = []

        for (let i = 1; i < lines.length; i++) {
            try {
                // super basic csv parsing this will break on complex csvs but whatever
                const values = lines[i].match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || []
                const cleanValues = values.map(v => v.replace(/^"|"$/g, '').replace(/""/g, '"'))

                if (cleanValues.length < 7) {
                    errors.push({ line: i + 1, error: 'not enough columns' })
                    continue
                }

                const product = this.addProduct({
                    sku: cleanValues[1] || `SKU-${utils.generateId()}`,
                    name: cleanValues[2],
                    description: cleanValues[3] || '',
                    price: parseFloat(cleanValues[4]) || 0,
                    cost: parseFloat(cleanValues[5]) || 0,
                    quantity: parseInt(cleanValues[6]) || 0,
                    location: cleanValues[9] || '',
                    tags: cleanValues[10] ? cleanValues[10].split(';') : []
                })

                imported.push(product)
            } catch (err) {
                errors.push({ line: i + 1, error: err.message })
            }
        }

        return { imported: imported.length, errors }
    }
}

// ============================================
// CLI STUFF
// ============================================

// simple command line interface for testing and basic usage
class InventoryCLI {
    constructor() {
        this.inventory = new InventoryManager()
        this.running = true

        // setup event listeners
        this.inventory.on('lowStock', (product) => {
            console.log(`\n⚠️  LOW STOCK ALERT: ${product.name} only has ${product.quantity} left!\n`)
        })
    }

    async run() {
        console.log('\n=== inventory management system ===')
        console.log('type help to see commands\n')

        const readline = require('readline')
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        })

        const prompt = () => {
            rl.question('inventory> ', (input) => {
                if (!input.trim()) {
                    prompt()
                    return
                }

                const [command, ...args] = input.trim().split(' ')

                try {
                    this.handleCommand(command.toLowerCase(), args)
                } catch (err) {
                    console.log(`error: ${err.message}`)
                }

                if (this.running) {
                    prompt()
                } else {
                    rl.close()
                }
            })
        }

        prompt()
    }

    handleCommand(command, args) {
        switch (command) {
            case 'help':
                this.showHelp()
                break

            case 'list':
                this.listProducts(args)
                break

            case 'add':
                this.addProduct(args)
                break

            case 'stock':
                this.modifyStock(args)
                break

            case 'search':
                this.searchProducts(args.join(' '))
                break

            case 'summary':
                this.showSummary()
                break

            case 'lowstock':
                this.showLowStock()
                break

            case 'history':
                this.showHistory(args[0])
                break

            case 'export':
                this.exportData()
                break

            case 'quit':
            case 'exit':
                console.log('bye!')
                this.running = false
                break

            default:
                console.log(`unknown command: ${command}. type help for options`)
        }
    }

    showHelp() {
        console.log(`
commands:
  help                    show this help
  list                    list all products
  add <sku> <name> <price> <qty>  add a new product
  stock <sku> <+/-qty>    add or remove stock
  search <term>           search products
  summary                 show inventory summary
  lowstock                show low stock items
  history [productId]     show transaction history
  export                  export to csv
  quit                    exit
        `)
    }

    listProducts(args) {
        const products = this.inventory.getAllProducts()
        if (products.length === 0) {
            console.log('no products yet')
            return
        }

        console.log('\n' + '-'.repeat(80))
        console.log(`${'SKU'.padEnd(15)} ${'Name'.padEnd(25)} ${'Price'.padEnd(10)} ${'Qty'.padEnd(8)} ${'Value'.padEnd(12)}`)
        console.log('-'.repeat(80))

        products.forEach(p => {
            const value = utils.formatCurrency(p.getTotalValue())
            const low = p.needsReorder() ? ' ⚠️' : ''
            console.log(`${p.sku.padEnd(15)} ${p.name.slice(0, 23).padEnd(25)} ${utils.formatCurrency(p.price).padEnd(10)} ${String(p.quantity).padEnd(8)} ${value}${low}`)
        })

        console.log('-'.repeat(80) + '\n')
    }

    addProduct(args) {
        if (args.length < 4) {
            console.log('usage: add <sku> <name> <price> <quantity>')
            return
        }

        const [sku, name, price, quantity] = args
        const product = this.inventory.addProduct({
            sku,
            name,
            price: parseFloat(price),
            quantity: parseInt(quantity)
        })

        console.log(`added product: ${product.name} (${product.id})`)
    }

    modifyStock(args) {
        if (args.length < 2) {
            console.log('usage: stock <sku> <+/-quantity>')
            return
        }

        const [sku, qtyStr] = args
        const product = this.inventory.getProductBySku(sku)
        if (!product) {
            console.log(`product not found: ${sku}`)
            return
        }

        const qty = parseInt(qtyStr)
        if (qty > 0) {
            this.inventory.addStock(product.id, qty, 'manual add')
            console.log(`added ${qty} to ${product.name}. new quantity: ${product.quantity}`)
        } else if (qty < 0) {
            this.inventory.removeStock(product.id, Math.abs(qty), 'manual remove')
            console.log(`removed ${Math.abs(qty)} from ${product.name}. new quantity: ${product.quantity}`)
        }
    }

    searchProducts(term) {
        if (!term) {
            console.log('usage: search <term>')
            return
        }

        const results = this.inventory.getAllProducts({ search: term })
        if (results.length === 0) {
            console.log('no matches found')
            return
        }

        console.log(`\nfound ${results.length} results:`)
        results.forEach(p => {
            console.log(`  [${p.sku}] ${p.name} - ${p.quantity} in stock`)
        })
        console.log('')
    }

    showSummary() {
        const summary = this.inventory.getInventorySummary()
        console.log(`
=== inventory summary ===
total products: ${summary.totalProducts}
total items: ${summary.totalItems}
total value: ${utils.formatCurrency(summary.totalValue)}
total cost: ${utils.formatCurrency(summary.totalCost)}
potential profit: ${utils.formatCurrency(summary.potentialProfit)}
average margin: ${summary.averageMargin.toFixed(1)}%
low stock items: ${summary.lowStockCount}
out of stock: ${summary.outOfStockCount}
        `)
    }

    showLowStock() {
        const items = this.inventory.getLowStockReport()
        if (items.length === 0) {
            console.log('no low stock items nice!')
            return
        }

        console.log('\n⚠️  low stock items:')
        items.forEach(item => {
            console.log(`  ${item.sku}: ${item.name} - ${item.currentStock}/${item.reorderPoint}`)
        })
        console.log('')
    }

    showHistory(productId) {
        const history = this.inventory.getTransactionHistory(productId, 20)
        if (history.length === 0) {
            console.log('no transactions yet')
            return
        }

        console.log('\nrecent transactions:')
        history.forEach(t => {
            const product = this.inventory.getProduct(t.productId)
            const name = product ? product.name : 'deleted'
            const sign = t.type === 'out' ? '-' : '+'
            console.log(`  ${t.timestamp.slice(0, 16)} | ${t.type.padEnd(10)} | ${sign}${t.quantity} | ${name}`)
        })
        console.log('')
    }

    exportData() {
        const csv = this.inventory.exportToCsv()
        const filename = `inventory_export_${Date.now()}.csv`
        fs.writeFileSync(filename, csv)
        console.log(`exported to ${filename}`)
    }
}

// ============================================
// MAIN
// ============================================

// if running directly start the cli otherwise export for use as module
if (require.main === module) {
    const cli = new InventoryCLI()

    // add some sample data if empty
    if (cli.inventory.products.size === 0) {
        console.log('adding sample data...')

        // add some categories
        const electronics = cli.inventory.addCategory({ name: 'Electronics', description: 'electronic stuff' })
        const clothing = cli.inventory.addCategory({ name: 'Clothing', description: 'clothes and accessories' })

        // add a supplier
        const supplier = cli.inventory.addSupplier({
            name: 'Acme Wholesale',
            contactName: 'John Smith',
            email: 'john@acme.com',
            phone: '555-1234'
        })

        // add some products
        cli.inventory.addProduct({
            sku: 'PHONE-001',
            name: 'Smartphone X',
            description: 'Latest smartphone model',
            price: 699.99,
            cost: 450,
            quantity: 25,
            categoryId: electronics.id,
            supplierId: supplier.id,
            tags: ['phone', 'mobile', 'tech']
        })

        cli.inventory.addProduct({
            sku: 'LAPTOP-001',
            name: 'ProBook Laptop',
            description: '15 inch laptop',
            price: 1299.99,
            cost: 800,
            quantity: 8,
            categoryId: electronics.id,
            supplierId: supplier.id,
            reorderPoint: 5,
            tags: ['laptop', 'computer']
        })

        cli.inventory.addProduct({
            sku: 'SHIRT-001',
            name: 'Cotton T-Shirt',
            description: 'Basic cotton tee',
            price: 24.99,
            cost: 8,
            quantity: 150,
            categoryId: clothing.id,
            tags: ['shirt', 'casual']
        })

        cli.inventory.addProduct({
            sku: 'HEADPHONES-001',
            name: 'Wireless Headphones',
            description: 'Bluetooth over-ear headphones',
            price: 149.99,
            cost: 65,
            quantity: 3,
            categoryId: electronics.id,
            supplierId: supplier.id,
            reorderPoint: 10,
            tags: ['audio', 'bluetooth']
        })

        console.log('sample data added\n')
    }

    cli.run()
}

// export for use as a module
module.exports = {
    InventoryManager,
    Product,
    Category,
    Supplier,
    StockTransaction,
    utils,
    CONFIG
}
