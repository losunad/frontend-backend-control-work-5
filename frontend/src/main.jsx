
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import './style.css';

const api = axios.create({ baseURL: '/api' });

function App() {
  const [products, setProducts] = useState([]);
  const [stats, setStats] = useState([]);
  const [posts, setPosts] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [aiText, setAiText] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ title:'', category:'', description:'', price:'', stock:'' });
  const [post, setPost] = useState({ author:'Студент', text:'' });
  const [taskTitle, setTaskTitle] = useState('');

  async function loadAll() {
    const [p, s, po, t] = await Promise.all([
      api.get('/products'),
      api.get('/stats'),
      api.get('/posts'),
      api.get('/tasks')
    ]);
    setProducts(p.data.data || []);
    setStats(s.data || []);
    setPosts(po.data || []);
    setTasks(t.data || []);
  }

  useEffect(() => { loadAll(); }, []);

  async function addProduct(e) {
    e.preventDefault();
    await api.post('/products', {
      ...form,
      price: Number(form.price),
      stock: Number(form.stock)
    });
    setForm({ title:'', category:'', description:'', price:'', stock:'' });
    setMessage('Товар добавлен. Кэш Redis будет сброшен.');
    loadAll();
  }

  async function deleteProduct(id) {
    await api.delete(`/products/${id}`);
    loadAll();
  }

  async function createOrder(productId) {
    const res = await api.post('/orders', { productId, quantity: 1 });
    setMessage(res.data.message);
  }

  async function addPost(e) {
    e.preventDefault();
    await api.post('/posts', post);
    setPost({ ...post, text:'' });
    loadAll();
  }

  async function addTask(e) {
    e.preventDefault();
    await api.post('/tasks', { title: taskTitle });
    setTaskTitle('');
    loadAll();
  }

  async function toggleTask(id) {
    await api.patch(`/tasks/${id}/toggle`);
    loadAll();
  }

  async function askAi() {
    const res = await api.post('/ai/idea', { text: aiText });
    setAiAnswer(res.data.answer);
  }

  return (
    <div className="container">
      <div className="header">
        <div>
          <h1>Контрольная работа №5</h1>
          <div className="subtitle">PostgreSQL · Redis · RabbitMQ · Лендинг · Форум · Магазин · Задачи · AI</div>
        </div>
        <div className="card">
          <b>API:</b> /api/health
        </div>
      </div>

      {message && <div className="card" style={{background:'#dcfce7'}}>{message}</div>}

      <div className="card">
        <h2>Интернет-магазин</h2>
        <form className="form" onSubmit={addProduct}>
          <input placeholder="Название" value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required />
          <input placeholder="Категория" value={form.category} onChange={e=>setForm({...form,category:e.target.value})} required />
          <input placeholder="Описание" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} />
          <input placeholder="Цена" type="number" value={form.price} onChange={e=>setForm({...form,price:e.target.value})} required />
          <input placeholder="Количество" type="number" value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})} required />
          <button>Добавить товар</button>
        </form>
      </div>

      <div className="columns">
        <div className="card">
          <h2>Товары</h2>
          {products.map(p => (
            <div className="product" key={p.id}>
              <h3>{p.title}</h3>
              <span className="badge">{p.category}</span>
              <p>{p.description}</p>
              <b>{Number(p.price).toLocaleString()} ₽</b>
              <p className="small">Остаток: {p.stock}</p>
              <button className="green" onClick={()=>createOrder(p.id)}>Создать заказ в RabbitMQ</button>{' '}
              <button className="red" onClick={()=>deleteProduct(p.id)}>Удалить</button>
            </div>
          ))}
        </div>

        <div className="card">
          <h2>SQL Aggregation</h2>
          {stats.map((s, i) => (
            <p key={i}><b>{s.category}</b>: {s.count} шт., сумма склада {Number(s.totalValue || 0).toLocaleString()} ₽</p>
          ))}
          <p className="small">Данные берутся из PostgreSQL через Sequelize, список товаров кэшируется в Redis.</p>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Мини-форум</h2>
          <form onSubmit={addPost} className="form" style={{gridTemplateColumns:'1fr'}}>
            <input placeholder="Автор" value={post.author} onChange={e=>setPost({...post,author:e.target.value})}/>
            <textarea placeholder="Сообщение" value={post.text} onChange={e=>setPost({...post,text:e.target.value})} required />
            <button>Опубликовать</button>
          </form>
          {posts.map(p => <div className="product" key={p.id}><b>{p.author}</b><p>{p.text}</p></div>)}
        </div>

        <div className="card">
          <h2>Менеджер задач</h2>
          <form onSubmit={addTask} className="form" style={{gridTemplateColumns:'1fr auto'}}>
            <input placeholder="Новая задача" value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} required/>
            <button>Добавить</button>
          </form>
          {tasks.map(t => (
            <div className="product" key={t.id}>
              <label>
                <input type="checkbox" checked={t.done} onChange={()=>toggleTask(t.id)} /> {t.title}
              </label>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>AI интеграция</h2>
        <div className="form" style={{gridTemplateColumns:'1fr auto'}}>
          <input placeholder="Например: как улучшить магазин?" value={aiText} onChange={e=>setAiText(e.target.value)} />
          <button onClick={askAi}>Спросить AI</button>
        </div>
        {aiAnswer && <pre>{aiAnswer}</pre>}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
