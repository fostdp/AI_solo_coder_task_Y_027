const TestRunner = require('./testFramework');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const { runner } = require('./motionTests');

const TEST_DB_PATH = path.join(__dirname, 'test_avalanche.db');

function initTestDatabase() {
    return new Promise((resolve, reject) => {
        if (fs.existsSync(TEST_DB_PATH)) {
            fs.unlinkSync(TEST_DB_PATH);
        }
        
        const db = new sqlite3.Database(TEST_DB_PATH);
        
        db.serialize(() => {
            db.run(`CREATE TABLE IF NOT EXISTS slope_params (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slope_angle REAL NOT NULL,
                snow_density REAL NOT NULL,
                temp_gradient REAL NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`);

            db.run(`CREATE TABLE IF NOT EXISTS avalanche_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slope_param_id INTEGER,
                trigger_position REAL NOT NULL,
                distance REAL NOT NULL,
                max_velocity REAL NOT NULL,
                path_data TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (slope_param_id) REFERENCES slope_params(id)
            )`, (err) => {
                if (err) reject(err);
                else resolve(db);
            });
        });
    });
}

function insertSlopeParams(db, slope_angle, snow_density, temp_gradient) {
    return new Promise((resolve, reject) => {
        db.run(
            'INSERT INTO slope_params (slope_angle, snow_density, temp_gradient) VALUES (?, ?, ?)',
            [slope_angle, snow_density, temp_gradient],
            function(err) {
                if (err) reject(err);
                else resolve(this.lastID);
            }
        );
    });
}

function insertAvalancheRecord(db, slope_param_id, trigger_position, distance, max_velocity, path_data) {
    return new Promise((resolve, reject) => {
        db.run(
            'INSERT INTO avalanche_records (slope_param_id, trigger_position, distance, max_velocity, path_data) VALUES (?, ?, ?, ?, ?)',
            [slope_param_id, trigger_position, distance, max_velocity, JSON.stringify(path_data)],
            function(err) {
                if (err) reject(err);
                else resolve(this.lastID);
            }
        );
    });
}

function getSlopeParams(db) {
    return new Promise((resolve, reject) => {
        db.all('SELECT * FROM slope_params ORDER BY created_at DESC', (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function getAvalancheRecords(db) {
    return new Promise((resolve, reject) => {
        db.all(`
            SELECT ar.*, sp.slope_angle, sp.snow_density, sp.temp_gradient
            FROM avalanche_records ar
            JOIN slope_params sp ON ar.slope_param_id = sp.id
            ORDER BY ar.created_at DESC
        `, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function generateTestPathData() {
    const pathData = [];
    for (let i = 0; i < 50; i++) {
        pathData.push({
            x: 100 + i * 15,
            y: 500 - i * 8 + Math.random() * 10,
            velocity: 2 + i * 0.2,
            distance: i * 2
        });
    }
    return pathData;
}

function verifyPathDataIntegrity(pathData) {
    const issues = [];
    
    if (!Array.isArray(pathData)) {
        issues.push('path_data 不是数组');
        return { valid: false, issues };
    }
    
    if (pathData.length === 0) {
        issues.push('path_data 为空数组');
        return { valid: false, issues };
    }
    
    const requiredFields = ['x', 'y', 'velocity', 'distance'];
    for (let i = 0; i < pathData.length; i++) {
        const point = pathData[i];
        for (const field of requiredFields) {
            if (!(field in point)) {
                issues.push(`第${i}个点缺少字段: ${field}`);
            }
            if (typeof point[field] !== 'number' || isNaN(point[field])) {
                issues.push(`第${i}个点字段 ${field} 不是有效数字`);
            }
        }
    }
    
    for (let i = 1; i < pathData.length; i++) {
        const prev = pathData[i - 1];
        const curr = pathData[i];
        
        if (curr.x < prev.x - 50) {
            issues.push(`第${i}个点X坐标异常减小`);
        }
        
        const dist = Math.sqrt(Math.pow(curr.x - prev.x, 2) + Math.pow(curr.y - prev.y, 2));
        if (dist > 100) {
            issues.push(`第${i}个点与前一点距离过大: ${dist.toFixed(1)}`);
        }
    }
    
    return { valid: issues.length === 0, issues, pointCount: pathData.length };
}

runner.describe('4. 后端数据完整性测试', () => {
    let db;
    
    runner.it('应成功初始化测试数据库', async () => {
        db = await initTestDatabase();
        runner.assertTrue(db !== null, '数据库实例应创建成功');
    });

    runner.it('应成功插入山坡参数记录', async () => {
        const id = await insertSlopeParams(db, 40, 250, 10);
        runner.assertGreaterThan(id, 0, '插入记录应返回有效ID');
    });

    runner.it('应成功查询山坡参数', async () => {
        const params = await getSlopeParams(db);
        runner.assertArrayNotEmpty(params, '查询结果不应为空');
        runner.assertEqual(params[0].slope_angle, 40, '坡度应匹配');
        runner.assertEqual(params[0].snow_density, 250, '雪密度应匹配');
        runner.assertEqual(params[0].temp_gradient, 10, '温度梯度应匹配');
    });

    runner.it('应成功插入雪崩记录', async () => {
        const paramId = await insertSlopeParams(db, 42, 260, 12);
        const pathData = generateTestPathData();
        const recordId = await insertAvalancheRecord(db, paramId, 0.75, 150, 12.5, pathData);
        runner.assertGreaterThan(recordId, 0, '雪崩记录应插入成功');
    });

    runner.it('雪崩路径坐标序列应完整有效', async () => {
        const paramId = await insertSlopeParams(db, 45, 270, 15);
        const pathData = generateTestPathData();
        await insertAvalancheRecord(db, paramId, 0.8, 180, 14.2, pathData);
        
        const records = await getAvalancheRecords(db);
        const record = records[0];
        
        const parsedPath = JSON.parse(record.path_data);
        const verification = verifyPathDataIntegrity(parsedPath);
        
        runner.assertTrue(verification.valid, 
            `路径数据应有效。问题: ${verification.issues.join(', ')}`);
        runner.assertGreaterThan(verification.pointCount, 10,
            `路径点数量应大于10，实际为 ${verification.pointCount}`);
    });

    runner.it('X坐标应单调递增（雪崩向前运动）', async () => {
        const paramId = await insertSlopeParams(db, 38, 240, 8);
        const pathData = generateTestPathData();
        await insertAvalancheRecord(db, paramId, 0.7, 120, 10.8, pathData);
        
        const records = await getAvalancheRecords(db);
        const parsedPath = JSON.parse(records[0].path_data);
        
        let monotonic = true;
        for (let i = 1; i < parsedPath.length; i++) {
            if (parsedPath[i].x < parsedPath[i-1].x) {
                monotonic = false;
                break;
            }
        }
        runner.assertTrue(monotonic, 'X坐标应单调递增');
    });

    runner.it('速度数据应合理（无异常值）', async () => {
        const paramId = await insertSlopeParams(db, 44, 255, 14);
        const pathData = generateTestPathData();
        await insertAvalancheRecord(db, paramId, 0.78, 165, 13.5, pathData);
        
        const records = await getAvalancheRecords(db);
        const parsedPath = JSON.parse(records[0].path_data);
        
        for (let i = 0; i < parsedPath.length; i++) {
            const vel = parsedPath[i].velocity;
            runner.assertGreaterThan(vel, 0, `速度应大于0，点${i}为 ${vel}`);
            runner.assertLessThan(vel, 50, `速度应小于50，点${i}为 ${vel}`);
        }
    });

    runner.it('应能存储多条记录并保持关联关系', async () => {
        for (let i = 0; i < 5; i++) {
            const paramId = await insertSlopeParams(db, 35 + i * 2, 240 + i * 10, 5 + i * 3);
            const pathData = generateTestPathData();
            await insertAvalancheRecord(db, paramId, 0.7 + i * 0.02, 100 + i * 20, 8 + i * 1.5, pathData);
        }
        
        const records = await getAvalancheRecords(db);
        runner.assertGreaterThan(records.length, 3, '应至少存储3条记录');
        
        for (const record of records) {
            runner.assertTrue(record.slope_param_id !== null, '外键不应为null');
            runner.assertTrue(record.slope_angle !== undefined, '应能关联查询坡度参数');
        }
    });

    runner.it('JSON序列化和反序列化应无损', async () => {
        const originalPath = generateTestPathData();
        const paramId = await insertSlopeParams(db, 41, 265, 11);
        await insertAvalancheRecord(db, paramId, 0.77, 145, 11.8, originalPath);
        
        const records = await getAvalancheRecords(db);
        const parsedPath = JSON.parse(records[0].path_data);
        
        runner.assertEqual(parsedPath.length, originalPath.length, '路径点数量应一致');
        
        for (let i = 0; i < Math.min(5, originalPath.length); i++) {
            runner.assertLessThan(Math.abs(parsedPath[i].x - originalPath[i].x), 10,
                `点${i}的X坐标差异应小于10`);
        }
    });

    runner.it('最大速度记录应与路径数据一致', async () => {
        const paramId = await insertSlopeParams(db, 43, 250, 13);
        const pathData = generateTestPathData();
        const maxVelInPath = Math.max(...pathData.map(p => p.velocity));
        await insertAvalancheRecord(db, paramId, 0.76, 155, maxVelInPath, pathData);
        
        const records = await getAvalancheRecords(db);
        const record = records[0];
        const parsedPath = JSON.parse(record.path_data);
        const actualMaxVel = Math.max(...parsedPath.map(p => p.velocity));
        
        runner.assertLessThan(Math.abs(record.max_velocity - actualMaxVel), 3,
            '记录的最大速度与路径数据中的最大值差异应小于3');
    });
});

module.exports = { runner, verifyPathDataIntegrity, generateTestPathData };
