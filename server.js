const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3005;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static('public'));

const DB_PATH = './avalanche.db';
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('数据库连接失败:', err.message);
  } else {
    console.log('✅ 数据库连接成功');
  }
});

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS slope_params (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slope_angle REAL NOT NULL,
    snow_density REAL NOT NULL,
    temp_gradient REAL NOT NULL,
    stability_factor REAL,
    critical_angle REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS avalanche_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slope_param_id INTEGER,
    trigger_position REAL NOT NULL,
    total_distance REAL NOT NULL,
    max_velocity REAL NOT NULL,
    avg_velocity REAL,
    total_frames INTEGER,
    total_particles INTEGER,
    stopped_particles INTEGER,
    path_data TEXT NOT NULL,
    simulation_report TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (slope_param_id) REFERENCES slope_params(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS avalanche_branches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avalanche_record_id INTEGER NOT NULL,
    branch_index INTEGER NOT NULL,
    color TEXT NOT NULL,
    max_velocity REAL NOT NULL,
    avg_velocity REAL,
    travel_distance REAL,
    particle_count INTEGER,
    path_data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (avalanche_record_id) REFERENCES avalanche_records(id),
    UNIQUE(avalanche_record_id, branch_index)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS failure_surfaces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slope_param_id INTEGER NOT NULL,
    start_distance REAL NOT NULL,
    end_distance REAL NOT NULL,
    total_length REAL NOT NULL,
    released_mass REAL NOT NULL,
    released_volume REAL NOT NULL,
    segment_count INTEGER NOT NULL,
    segment_data TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (slope_param_id) REFERENCES slope_params(id)
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_records_date ON avalanche_records(created_at)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_branches_record ON avalanche_branches(avalanche_record_id)`);

  console.log('✅ 数据库Schema初始化完成');
});

const dbApi = {
  run: (sql, params = []) => new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  }),
  get: (sql, params = []) => new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  }),
  all: (sql, params = []) => new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  })
};

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/params', async (req, res) => {
  try {
    const rows = await dbApi.all(
      'SELECT * FROM slope_params ORDER BY created_at DESC LIMIT ?',
      [req.query.limit || 20]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/params', async (req, res) => {
  try {
    const { slope_angle, snow_density, temp_gradient, stability_factor, critical_angle } = req.body;
    const result = await dbApi.run(
      `INSERT INTO slope_params 
       (slope_angle, snow_density, temp_gradient, stability_factor, critical_angle) 
       VALUES (?, ?, ?, ?, ?)`,
      [slope_angle, snow_density, temp_gradient, stability_factor || null, critical_angle || null]
    );
    res.json({ 
      id: result.lastID, 
      slope_angle, 
      snow_density, 
      temp_gradient,
      stability_factor,
      critical_angle
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/records', async (req, res) => {
  try {
    const rows = await dbApi.all(`
      SELECT 
        ar.*, 
        sp.slope_angle, 
        sp.snow_density, 
        sp.temp_gradient,
        (SELECT COUNT(*) FROM avalanche_branches ab WHERE ab.avalanche_record_id = ar.id) as branch_count
      FROM avalanche_records ar
      JOIN slope_params sp ON ar.slope_param_id = sp.id
      ORDER BY ar.created_at DESC 
      LIMIT ?
    `, [req.query.limit || 20]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/records/:id', async (req, res) => {
  try {
    const record = await dbApi.get(`
      SELECT 
        ar.*, 
        sp.slope_angle, 
        sp.snow_density, 
        sp.temp_gradient
      FROM avalanche_records ar
      JOIN slope_params sp ON ar.slope_param_id = sp.id
      WHERE ar.id = ?
    `, [req.params.id]);

    if (!record) {
      return res.status(404).json({ error: '记录不存在' });
    }

    const branches = await dbApi.all(`
      SELECT * FROM avalanche_branches 
      WHERE avalanche_record_id = ? 
      ORDER BY branch_index
    `, [req.params.id]);

    const failureSurface = await dbApi.get(`
      SELECT * FROM failure_surfaces 
      WHERE slope_param_id = ? 
      ORDER BY created_at DESC LIMIT 1
    `, [record.slope_param_id]);

    res.json({
      record,
      branches,
      failureSurface
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/records', async (req, res) => {
  try {
    const { 
      slope_param_id, 
      trigger_position, 
      distance, 
      max_velocity,
      avg_velocity,
      total_frames,
      total_particles,
      stopped_particles,
      path_data,
      branches,
      simulation_report,
      failure_surface
    } = req.body;

    await dbApi.run('BEGIN TRANSACTION');

    const recordResult = await dbApi.run(
      `INSERT INTO avalanche_records 
       (slope_param_id, trigger_position, total_distance, max_velocity, 
        avg_velocity, total_frames, total_particles, stopped_particles, 
        path_data, simulation_report) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        slope_param_id, 
        trigger_position, 
        distance, 
        max_velocity,
        avg_velocity || null,
        total_frames || null,
        total_particles || null,
        stopped_particles || null,
        JSON.stringify(path_data),
        simulation_report ? JSON.stringify(simulation_report) : null
      ]
    );

    const avalancheRecordId = recordResult.lastID;

    if (branches && Array.isArray(branches)) {
      for (const branch of branches) {
        await dbApi.run(
          `INSERT INTO avalanche_branches 
           (avalanche_record_id, branch_index, color, max_velocity, 
            avg_velocity, travel_distance, particle_count, path_data) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            avalancheRecordId,
            branch.id || branch.branch_index,
            branch.color,
            branch.maxVelocity,
            branch.avg_velocity || null,
            branch.travel_distance || null,
            branch.particle_count || null,
            JSON.stringify(branch.pathData)
          ]
        );
      }
    }

    if (failure_surface) {
      await dbApi.run(
        `INSERT INTO failure_surfaces 
         (slope_param_id, start_distance, end_distance, total_length, 
          released_mass, released_volume, segment_count, segment_data) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          slope_param_id,
          failure_surface.startDistance,
          failure_surface.endDistance,
          failure_surface.totalLength,
          failure_surface.releasedMass,
          failure_surface.releasedVolume,
          failure_surface.segmentCount,
          failure_surface.segmentData ? JSON.stringify(failure_surface.segmentData) : null
        ]
      );
    }

    await dbApi.run('COMMIT');

    res.json({ 
      id: avalancheRecordId, 
      branches_saved: branches ? branches.length : 0,
      has_failure_surface: !!failure_surface
    });
  } catch (err) {
    await dbApi.run('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/branches/:recordId', async (req, res) => {
  try {
    const branches = await dbApi.all(`
      SELECT * FROM avalanche_branches 
      WHERE avalanche_record_id = ? 
      ORDER BY branch_index
    `, [req.params.recordId]);
    res.json(branches);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/records/:id', async (req, res) => {
  try {
    await dbApi.run('BEGIN TRANSACTION');
    await dbApi.run('DELETE FROM avalanche_branches WHERE avalanche_record_id = ?', [req.params.id]);
    await dbApi.run('DELETE FROM avalanche_records WHERE id = ?', [req.params.id]);
    await dbApi.run('COMMIT');
    res.json({ success: true, message: '删除成功' });
  } catch (err) {
    await dbApi.run('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    const totalRecords = await dbApi.get('SELECT COUNT(*) as count FROM avalanche_records');
    const totalBranches = await dbApi.get('SELECT COUNT(*) as count FROM avalanche_branches');
    const totalParams = await dbApi.get('SELECT COUNT(*) as count FROM slope_params');
    const avgVelocity = await dbApi.get('SELECT AVG(max_velocity) as avg FROM avalanche_records');
    const avgDistance = await dbApi.get('SELECT AVG(total_distance) as avg FROM avalanche_records');

    res.json({
      total_records: totalRecords.count,
      total_branches: totalBranches.count,
      total_params: totalParams.count,
      avg_max_velocity: avgVelocity.avg,
      avg_distance: avgDistance.avg,
      database_size: null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

process.on('SIGINT', () => {
  db.close((err) => {
    if (err) {
      console.error('关闭数据库错误:', err.message);
    } else {
      console.log('✅ 数据库连接已关闭');
    }
    process.exit(0);
  });
});

app.listen(PORT, () => {
  console.log(`\n🚀 雪崩模拟服务器启动成功！`);
  console.log(`📡 API服务: http://localhost:${PORT}`);
  console.log(`💾 数据库: ${DB_PATH}`);
  console.log(`\n📋 可用接口:`);
  console.log(`  GET  /api/health       - 健康检查`);
  console.log(`  GET  /api/stats        - 统计信息`);
  console.log(`  GET  /api/params       - 参数列表`);
  console.log(`  POST /api/params       - 保存参数`);
  console.log(`  GET  /api/records      - 记录列表`);
  console.log(`  GET  /api/records/:id  - 单条记录详情（含分支）`);
  console.log(`  POST /api/records      - 保存完整记录（含分支）`);
  console.log(`  DEL  /api/records/:id  - 删除记录`);
  console.log(`  GET  /api/branches/:id - 分支详情`);
  console.log(`\n${'='.repeat(60)}\n`);
});
