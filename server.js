const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('.'));
app.use('/uploads', express.static('uploads'));

// Criar pasta uploads se não existir
if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads');
}

// Configuração do MySQL
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '1667Migas@', // Altere para sua password do MySQL
    database: 'ginasio_db'
});

db.connect((err) => {
    if (err) {
        console.error('Erro ao conectar à base de dados:', err);
        return;
    }
    console.log('Conectado à base de dados MySQL');
});

// Configuração do Multer para upload de ficheiros
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    fileFilter: (req, file, cb) => {
        if (file.fieldname === 'fotografia') {
            const allowedTypes = /jpeg|jpg|png|gif/;
            const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
            const mimetype = allowedTypes.test(file.mimetype);
            
            if (mimetype && extname) {
                return cb(null, true);
            } else {
                cb(new Error('Apenas imagens são permitidas para fotografia'));
            }
        } else if (file.fieldname === 'documento') {
            const allowedTypes = /pdf|doc|docx|jpg|jpeg|png/;
            const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
            
            if (extname) {
                return cb(null, true);
            } else {
                cb(new Error('Apenas PDF, DOC ou imagens são permitidos para documento'));
            }
        } else {
            cb(null, true);
        }
    }
});

// ROTAS

// Rota raiz
app.get('/', (req, res) => {
    res.sendFile(__dirname + '/index.html');
});

// Rota de Registo
app.post('/api/register', upload.fields([
    { name: 'fotografia', maxCount: 1 },
    { name: 'documento', maxCount: 1 }
]), (req, res) => {
    try {
        const { nome, data_nascimento, morada, email, telefone, genero, password } = req.body;
        
        // Validação
        if (!nome || !data_nascimento || !morada || !email || !telefone || !genero || !password) {
            return res.status(400).json({ success: false, message: 'Todos os campos são obrigatórios' });
        }

        if (!req.files || !req.files.fotografia || !req.files.documento) {
            return res.status(400).json({ success: false, message: 'Fotografia e documento são obrigatórios' });
        }

        const fotografia = req.files.fotografia[0].filename;
        const documento = req.files.documento[0].filename;

        const sql = `INSERT INTO utilizadores (nome, data_nascimento, morada, email, telefone, genero, fotografia, documento, password, tipo) 
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'cliente')`;
        
        db.query(sql, [nome, data_nascimento, morada, email, telefone, genero, fotografia, documento, password], (err, result) => {
            if (err) {
                if (err.code === 'ER_DUP_ENTRY') {
                    return res.status(400).json({ success: false, message: 'Email já registado' });
                }
                console.error('Erro ao registar:', err);
                return res.status(500).json({ success: false, message: 'Erro ao registar utilizador' });
            }
            
            res.json({ success: true, message: 'Registo realizado com sucesso!' });
        });
    } catch (error) {
        console.error('Erro no registo:', error);
        res.status(500).json({ success: false, message: 'Erro no servidor' });
    }
});

// Rota de Login
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email e password são obrigatórios' });
    }

    const sql = 'SELECT id, nome, email, tipo, telefone, data_nascimento, genero, fotografia FROM utilizadores WHERE email = ? AND password = ?';
    
    db.query(sql, [email, password], (err, results) => {
        if (err) {
            console.error('Erro no login:', err);
            return res.status(500).json({ success: false, message: 'Erro no servidor' });
        }

        if (results.length === 0) {
            return res.status(401).json({ success: false, message: 'Email ou password incorretos' });
        }

        const user = results[0];
        res.json({ 
            success: true, 
            message: 'Login realizado com sucesso',
            user: {
                id: user.id,
                nome: user.nome,
                email: user.email,
                tipo: user.tipo,
                telefone: user.telefone,
                data_nascimento: user.data_nascimento,
                genero: user.genero,
                fotografia: user.fotografia
            }
        });
    });
});

// Rota para criar aula (apenas Admin)
app.post('/api/aulas', (req, res) => {
    const { nome, dia_semana, horario, capacidade, userId, userTipo } = req.body;

    if (userTipo !== 'admin') {
        return res.status(403).json({ success: false, message: 'Sem permissão' });
    }

    const sql = 'INSERT INTO aulas (nome, dia_semana, horario, capacidade) VALUES (?, ?, ?, ?)';
    
    db.query(sql, [nome, dia_semana, horario, capacidade || 20], (err, result) => {
        if (err) {
            console.error('Erro ao criar aula:', err);
            return res.status(500).json({ success: false, message: 'Erro ao criar aula' });
        }
        
        res.json({ success: true, message: 'Aula criada com sucesso!', aulaId: result.insertId });
    });
});

// Rota para listar aulas
app.get('/api/aulas', (req, res) => {
    const sql = `SELECT a.*, COUNT(i.id) as inscritos 
                 FROM aulas a 
                 LEFT JOIN inscricoes_aulas i ON a.id = i.id_aula 
                 GROUP BY a.id 
                 ORDER BY a.dia_semana, a.horario`;
    
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Erro ao listar aulas:', err);
            return res.status(500).json({ success: false, message: 'Erro ao listar aulas' });
        }
        
        res.json(results);
    });
});

// Rota para inscrição em aula
app.post('/api/inscricoes', (req, res) => {
    const { id_aula, id_utilizador } = req.body;

    // Verificar capacidade
    const checkSql = `SELECT a.capacidade, COUNT(i.id) as inscritos 
                      FROM aulas a 
                      LEFT JOIN inscricoes_aulas i ON a.id = i.id_aula 
                      WHERE a.id = ? 
                      GROUP BY a.id`;
    
    db.query(checkSql, [id_aula], (err, results) => {
        if (err) {
            console.error('Erro ao verificar capacidade:', err);
            return res.status(500).json({ success: false, message: 'Erro ao verificar capacidade' });
        }

        if (results.length > 0 && results[0].inscritos >= results[0].capacidade) {
            return res.status(400).json({ success: false, message: 'Aula cheia' });
        }

        const sql = 'INSERT INTO inscricoes_aulas (id_aula, id_utilizador) VALUES (?, ?)';
        
        db.query(sql, [id_aula, id_utilizador], (err, result) => {
            if (err) {
                if (err.code === 'ER_DUP_ENTRY') {
                    return res.status(400).json({ success: false, message: 'Já inscrito nesta aula' });
                }
                console.error('Erro ao inscrever:', err);
                return res.status(500).json({ success: false, message: 'Erro ao inscrever' });
            }
            
            res.json({ success: true, message: 'Inscrição realizada com sucesso!' });
        });
    });
});

// Rota para eliminar aula (apenas Admin)
app.delete('/api/aulas/:aulaId', (req, res) => {
    const { aulaId } = req.params;

    // Primeiro eliminar inscrições
    const deleteSql = 'DELETE FROM inscricoes_aulas WHERE id_aula = ?';
    
    db.query(deleteSql, [aulaId], (err) => {
        if (err) {
            console.error('Erro ao eliminar inscrições:', err);
            return res.status(500).json({ success: false, message: 'Erro ao eliminar aula' });
        }

        // Depois eliminar aula
        const deleteAulaSql = 'DELETE FROM aulas WHERE id = ?';
        
        db.query(deleteAulaSql, [aulaId], (err, result) => {
            if (err) {
                console.error('Erro ao eliminar aula:', err);
                return res.status(500).json({ success: false, message: 'Erro ao eliminar aula' });
            }
            
            res.json({ success: true, message: 'Aula eliminada com sucesso!' });
        });
    });
});

// Rota para cancelar inscrição
app.delete('/api/inscricoes/:aulaId/:userId', (req, res) => {
    const { aulaId, userId } = req.params;
    
    const sql = 'DELETE FROM inscricoes_aulas WHERE id_aula = ? AND id_utilizador = ?';
    
    db.query(sql, [aulaId, userId], (err, result) => {
        if (err) {
            console.error('Erro ao cancelar inscrição:', err);
            return res.status(500).json({ success: false, message: 'Erro ao cancelar inscrição' });
        }
        
        res.json({ success: true, message: 'Inscrição cancelada com sucesso!' });
    });
});

// Rota para ver inscritos numa aula (apenas Admin)
app.get('/api/aulas/:id/inscritos', (req, res) => {
    const { id } = req.params;
    
    const sql = `SELECT u.nome, u.email 
                 FROM inscricoes_aulas i 
                 JOIN utilizadores u ON i.id_utilizador = u.id 
                 WHERE i.id_aula = ?
                 ORDER BY u.nome`;
    
    db.query(sql, [id], (err, results) => {
        if (err) {
            console.error('Erro ao listar inscritos:', err);
            return res.status(500).json({ success: false, message: 'Erro ao listar inscritos' });
        }
        
        res.json({ success: true, inscritos: results });
    });
});

// Rota para verificar inscrições do utilizador
app.get('/api/minhas-inscricoes/:userId', (req, res) => {
    const { userId } = req.params;
    
    const sql = `SELECT a.*, COUNT(i.id) as inscritos
                 FROM aulas a
                 JOIN inscricoes_aulas i ON a.id = i.id_aula
                 WHERE i.id_utilizador = ?
                 GROUP BY a.id
                 ORDER BY a.dia_semana, a.horario`;
    
    db.query(sql, [userId], (err, results) => {
        if (err) {
            console.error('Erro ao listar inscrições:', err);
            return res.status(500).json({ success: false, message: 'Erro ao listar inscrições' });
        }
        
        res.json(results);
    });
});

// Rota para listar todos os utilizadores (apenas Admin)
app.get('/api/utilizadores', (req, res) => {
    const sql = 'SELECT id, nome, email, telefone, genero, data_nascimento, tipo, fotografia, documento FROM utilizadores ORDER BY nome';
    
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Erro ao listar utilizadores:', err);
            return res.status(500).json({ success: false, message: 'Erro ao listar utilizadores' });
        }
        
        res.json(results);
    });
});

// Rota para listar inscritos numa aula (apenas Admin)
app.get('/api/aulas/:aulaId/inscritos', (req, res) => {
    const { aulaId } = req.params;
    
    const sql = `SELECT u.id, u.nome, u.email, u.telefone, u.genero, u.data_nascimento
                 FROM inscricoes_aulas i 
                 JOIN utilizadores u ON i.id_utilizador = u.id 
                 WHERE i.id_aula = ?
                 ORDER BY u.nome`;
    
    db.query(sql, [aulaId], (err, results) => {
        if (err) {
            console.error('Erro ao listar inscritos:', err);
            return res.status(500).json({ success: false, message: 'Erro ao listar inscritos' });
        }
        
        res.json(results);
    });
});

// Rota para atualizar perfil
app.put('/api/utilizadores/:userId', upload.single('fotografia'), (req, res) => {
    const { userId } = req.params;
    const { nome, email, telefone, data_nascimento, genero } = req.body;

    console.log('Atualizando utilizador:', userId);
    console.log('Dados:', { nome, email, telefone, data_nascimento, genero });
    console.log('Arquivo:', req.file);

    // Se houver foto, atualizar com foto
    if (req.file) {
        console.log('Atualizando com foto:', req.file.filename);
        const sql = 'UPDATE utilizadores SET nome = ?, email = ?, telefone = ?, data_nascimento = ?, genero = ?, fotografia = ? WHERE id = ?';
        
        db.query(sql, [nome, email, telefone, data_nascimento, genero, req.file.filename, userId], (err) => {
            if (err) {
                console.error('Erro ao atualizar:', err);
                return res.status(500).json({ success: false, message: 'Erro ao atualizar: ' + err.message });
            }
            res.json({ 
                success: true, 
                message: 'Perfil atualizado com sucesso!',
                fotografia: req.file.filename
            });
        });
    } else {
        // Sem foto, apenas atualizar dados
        console.log('Atualizando sem foto');
        const sql = 'UPDATE utilizadores SET nome = ?, email = ?, telefone = ?, data_nascimento = ?, genero = ? WHERE id = ?';
        
        db.query(sql, [nome, email, telefone, data_nascimento, genero, userId], (err) => {
            if (err) {
                console.error('Erro ao atualizar:', err);
                return res.status(500).json({ success: false, message: 'Erro ao atualizar: ' + err.message });
            }
            res.json({ success: true, message: 'Perfil atualizado com sucesso!' });
        });
    }
});

// Iniciar servidor
app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
});