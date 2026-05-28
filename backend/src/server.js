
import express from 'express';
import cors from 'cors';
import { Sequelize, DataTypes, Op } from 'sequelize';
import Redis from 'ioredis';
import amqp from 'amqplib';

const PORT = process.env.PORT || 4000;
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://cw5:cw5@localhost:5433/cw5db';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6380';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://localhost:5673';

const app = express();
app.use(cors());
app.use(express.json());

const sequelize = new Sequelize(DATABASE_URL, { logging: false });
const redis = new Redis(REDIS_URL);

const User = sequelize.define('User', {
  name: { type: DataTypes.STRING, allowNull: false },
  email: { type: DataTypes.STRING, allowNull: false, unique: true }
});

const Product = sequelize.define('Product', {
  title: { type: DataTypes.STRING, allowNull: false },
  category: { type: DataTypes.STRING, allowNull: false },
  price: { type: DataTypes.DECIMAL(10, 2), allowNull: false, validate: { min: 0 } },
  stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, validate: { min: 0 } }
});

const Post = sequelize.define('Post', {
  author: { type: DataTypes.STRING, allowNull: false },
  text: { type: DataTypes.TEXT, allowNull: false }
});

const Task = sequelize.define('Task', {
  title: { type: DataTypes.STRING, allowNull: false },
  done: { type: DataTypes.BOOLEAN, defaultValue: false }
});

let channel = null;
async function connectRabbit() {
  try {
    const conn = await amqp.connect(RABBITMQ_URL);
    channel = await conn.createChannel();
    await channel.assertQueue('orders', { durable: true });
    channel.consume('orders', (msg) => {
      if (msg) {
        console.log('Worker получил заказ:', msg.content.toString());
        channel.ack(msg);
      }
    });
  } catch (e) {
    console.log('RabbitMQ пока недоступен, повтор через 5 секунд');
    setTimeout(connectRabbit, 5000);
  }
}

async function seed() {
  const count = await Product.count();
  if (count === 0) {
    await Product.bulkCreate([
      { title: 'Ноутбук', category: 'Техника', price: 65000, stock: 3 },
      { title: 'Клавиатура', category: 'Периферия', price: 3500, stock: 12 }
    ]);
  }
}

async function clearProductsCache() {
  const keys = await redis.keys('products:*');
  if (keys.length) await redis.del(keys);
}

app.get('/api/health', async (req, res) => {
  res.json({ status: 'ok', services: ['PostgreSQL', 'Redis', 'RabbitMQ'], time: new Date().toISOString() });
});

app.get('/api/products', async (req, res) => {
  const cacheKey = `products:${JSON.stringify(req.query)}`;
  const cached = await redis.get(cacheKey);
  if (cached) return res.json({ source: 'redis-cache', data: JSON.parse(cached) });

  const where = {};
  if (req.query.category) where.category = req.query.category;
  if (req.query.search) where.title = { [Op.iLike]: `%${req.query.search}%` };

  const products = await Product.findAll({ where, order: [['id', 'ASC']] });
  await redis.set(cacheKey, JSON.stringify(products), 'EX', 30);
  res.json({ source: 'postgres', data: products });
});

app.post('/api/products', async (req, res) => {
  const product = await sequelize.transaction(async (t) => {
    return Product.create(req.body, { transaction: t });
  });
  await clearProductsCache();
  res.status(201).json(product);
});

app.delete('/api/products/:id', async (req, res) => {
  await Product.destroy({ where: { id: req.params.id } });
  await clearProductsCache();
  res.json({ message: 'Товар удалён' });
});

app.get('/api/stats', async (req, res) => {
  const stats = await Product.findAll({
    attributes: [
      'category',
      [sequelize.fn('COUNT', sequelize.col('id')), 'count'],
      [sequelize.fn('SUM', sequelize.literal('price * stock')), 'totalValue']
    ],
    group: ['category']
  });
  res.json(stats);
});

app.post('/api/orders', async (req, res) => {
  const order = { id: Date.now(), productId: req.body.productId, quantity: req.body.quantity || 1 };
  if (channel) {
    channel.sendToQueue('orders', Buffer.from(JSON.stringify(order)), { persistent: true });
    res.status(202).json({ message: 'Заказ отправлен в очередь RabbitMQ', order });
  } else {
    res.status(503).json({ error: 'RabbitMQ недоступен' });
  }
});

app.get('/api/posts', async (req, res) => {
  res.json(await Post.findAll({ order: [['id', 'DESC']] }));
});

app.post('/api/posts', async (req, res) => {
  res.status(201).json(await Post.create(req.body));
});

app.get('/api/tasks', async (req, res) => {
  res.json(await Task.findAll({ order: [['id', 'DESC']] }));
});

app.post('/api/tasks', async (req, res) => {
  res.status(201).json(await Task.create(req.body));
});

app.patch('/api/tasks/:id/toggle', async (req, res) => {
  const task = await Task.findByPk(req.params.id);
  if (!task) return res.status(404).json({ error: 'Задача не найдена' });
  task.done = !task.done;
  await task.save();
  res.json(task);
});

app.post('/api/ai/idea', async (req, res) => {
  const text = req.body.text || '';
  res.json({
    title: 'AI-помощник',
    answer: `Идея по запросу "${text}": добавить фильтрацию, аналитику, уведомления и понятный интерфейс для пользователя.`
  });
});

async function start() {
  await sequelize.authenticate();
  await sequelize.sync();
  await seed();
  await connectRabbit();
  app.listen(PORT, () => console.log(`CW5 backend запущен на http://localhost:${PORT}`));
}

start().catch((e) => {
  console.error(e);
  process.exit(1);
});
