const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const TestRunner = (function() {
    let totalTests = 0;
    let passedTests = 0;
    let failedTests = 0;

    function test(name, fn) {
        totalTests++;
        console.log('\n[测试] ' + name);
        try {
            fn();
            passedTests++;
            console.log('  ✓ PASS');
        } catch (error) {
            failedTests++;
            console.log('  ✗ FAIL: ' + error.message);
        }
    }

    function assertEqual(actual, expected, message) {
        if (actual !== expected) {
            throw new Error((message || '') + ' 期望: ' + expected + ', 实际: ' + actual);
        }
    }

    function assertGreaterThan(a, b, message) {
        if (a <= b) {
            throw new Error((message || '') + ' 期望 ' + a + ' > ' + b);
        }
    }

    function assertTrue(value, message) {
        if (!value) {
            throw new Error((message || '') + ' 期望为 true, 实际: ' + value);
        }
    }

    function assertHasProperty(obj, prop, message) {
        if (!(prop in obj)) {
            throw new Error((message || '') + ' 对象应包含属性 ' + prop);
        }
    }

    function summary() {
        console.log('\n' + '='.repeat(70));
        console.log('📊 测试总结');
        console.log('='.repeat(70));
        console.log('总测试数: ' + totalTests);
        console.log('✅ 通过: ' + passedTests);
        console.log('❌ 失败: ' + failedTests);
        console.log('成功率: ' + ((passedTests / totalTests) * 100).toFixed(1) + '%');
        console.log('='.repeat(70));
        return { totalTests, passedTests, failedTests };
    }

    return { test, assertEqual, assertGreaterThan, assertTrue, assertHasProperty, summary };
})();

const FailureModule = require('./public/modules/FailureModule');
const MotionModule = require('./public/modules/MotionModule');

const TEST_DB_PATH = path.join(__dirname, 'tests', 'e2e_test_db.db');

function cleanUpTestDb() {
    if (fs.existsSync(TEST_DB_PATH)) {
        fs.unlinkSync(TEST_DB_PATH);
        console.log('  ℹ️  清理旧测试数据库');
    }
}

function initTestDatabase() {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database(TEST_DB_PATH);
        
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
            )`, (err) => {
                if (err) reject(err);
                else resolve(db);
            });
        });
    });
}

console.log('='.repeat(70));
console.log('🔬 雪崩模拟端到端集成测试');
console.log('='.repeat(70));

(async function runE2ETests() {
    cleanUpTestDb();
    const db = await initTestDatabase();
    const startX = 100, startY = 500, slopeLength = 600;

    console.log('\n📋 阶段 1: 破坏模块测试');
    console.log('-'.repeat(70));

    TestRunner.test('计算剪切稳定性 - 不稳定条件', () => {
        const result = FailureModule.calculateShearStability(40, 250, 10);
        TestRunner.assertGreaterThan(result.stabilityFactor, 0, '稳定性系数应大于0');
        TestRunner.assertGreaterThan(result.shearStress, 0, '剪应力应大于0');
        TestRunner.assertGreaterThan(result.shearStrength, 0, '抗剪强度应大于0');
    });

    TestRunner.test('坡度<5°时应返回稳定状态', () => {
        const result = FailureModule.calculateShearStability(3, 250, 10);
        TestRunner.assertEqual(result.stabilityFactor, Infinity, '坡度<5°时稳定性为无穷大');
        TestRunner.assertEqual(result.shearStress, 0, '坡度<5°时剪应力为0');
    });

    TestRunner.test('计算破坏面应包含完整数据', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        TestRunner.assertTrue(failureData.hasFailure, '不稳定条件下应触发破坏');
        TestRunner.assertHasProperty(failureData, 'failureSurface', '应包含破坏面数据');
        TestRunner.assertHasProperty(failureData, 'releasedSnow', '应包含释放雪量数据');
        TestRunner.assertHasProperty(failureData.failureSurface, 'startDistance', '破坏面应有起始距离');
        TestRunner.assertHasProperty(failureData.failureSurface, 'endDistance', '破坏面应有结束距离');
        TestRunner.assertGreaterThan(failureData.failureSurface.segments.length, 0, '破坏面应有分段');
        TestRunner.assertGreaterThan(failureData.releasedSnow.totalMass, 0, '释放质量应大于0');
    });

    TestRunner.test('粒子初始条件生成', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        
        TestRunner.assertGreaterThan(particleData.totalParticles, 100, '应生成足够粒子');
        TestRunner.assertEqual(particleData.branchCount, 3, '应生成3个分支');
        TestRunner.assertEqual(particleData.particles.length, particleData.totalParticles, '粒子数应匹配');
        TestRunner.assertEqual(particleData.branches.length, particleData.branchCount, '分支数应匹配');
    });

    TestRunner.test('每个粒子应包含完整属性', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        
        particleData.particles.forEach((p, idx) => {
            if (idx === 0) {
                TestRunner.assertHasProperty(p, 'id', '粒子应有ID');
                TestRunner.assertHasProperty(p, 'branchId', '粒子应有分支ID');
                TestRunner.assertHasProperty(p, 'x', '粒子应有x坐标');
                TestRunner.assertHasProperty(p, 'y', '粒子应有y坐标');
                TestRunner.assertHasProperty(p, 'mass', '粒子应有质量');
                TestRunner.assertHasProperty(p, 'size', '粒子应有大小');
            }
        });
    });

    console.log('\n🏃 阶段 2: 运动模块测试');
    console.log('-'.repeat(70));

    TestRunner.test('运动模块初始化', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        const initResult = MotionModule.initializeSimulation(fullData, startX, startY, 40);
        
        TestRunner.assertTrue(initResult.success, '初始化应成功');
        TestRunner.assertGreaterThan(initResult.particleCount, 100, '粒子数应正确');
        TestRunner.assertEqual(initResult.branchCount, 3, '分支数应正确');
    });

    TestRunner.test('启动模拟', () => {
        const started = MotionModule.startSimulation();
        TestRunner.assertTrue(started, '应成功启动模拟');
    });

    TestRunner.test('单帧更新应更新粒子状态', () => {
        const stateBefore = MotionModule.getSimulationState();
        const posBefore = stateBefore.particles[0].x;
        
        MotionModule.updateSimulationFrame();
        
        const stateAfter = MotionModule.getSimulationState();
        const posAfter = stateAfter.particles[0].x;
        
        TestRunner.assertGreaterThan(posAfter, posBefore, '粒子应沿斜坡向下移动');
    });

    TestRunner.test('多帧更新后速度应增加', () => {
        const stateBefore = MotionModule.getSimulationState();
        const velBefore = Math.hypot(stateBefore.particles[0].vx, stateBefore.particles[0].vy);
        
        for (let i = 0; i < 20; i++) {
            MotionModule.updateSimulationFrame();
        }
        
        const stateAfter = MotionModule.getSimulationState();
        const velAfter = Math.hypot(stateAfter.particles[0].vx, stateAfter.particles[0].vy);
        
        TestRunner.assertGreaterThan(velAfter, velBefore, '速度应增加');
    });

    TestRunner.test('地形约束检测', () => {
        const state = MotionModule.getSimulationState();
        const testParticle = state.particles[0];
        
        const terrainInfo = MotionModule.getParticleTerrainInfo(testParticle);
        
        TestRunner.assertHasProperty(terrainInfo, 'terrainType', '应返回地形类型');
        TestRunner.assertHasProperty(terrainInfo, 'terrainY', '应返回地形Y坐标');
        TestRunner.assertHasProperty(terrainInfo, 'normal', '应返回法向量');
    });

    TestRunner.test('碰撞统计应更新', () => {
        const state = MotionModule.getSimulationState();
        TestRunner.assertHasProperty(state.collisionStats, 'totalCollisions', '应有总碰撞数');
        TestRunner.assertHasProperty(state.collisionStats, 'slopeCollisions', '应有坡面碰撞数');
        TestRunner.assertHasProperty(state.collisionStats, 'transitionCollisions', '应有过渡区碰撞数');
        TestRunner.assertHasProperty(state.collisionStats, 'flatCollisions', '应有平地碰撞数');
    });

    TestRunner.test('分支轨迹数据应记录', () => {
        const state = MotionModule.getSimulationState();
        
        state.branches.forEach(branch => {
            TestRunner.assertGreaterThan(branch.pathData.length, 0, '每个分支应有轨迹数据');
        });
    });

    TestRunner.test('生成模拟报告', () => {
        const report = MotionModule.generateSimulationReport();
        
        TestRunner.assertHasProperty(report, 'totalParticles', '报告应有总粒子数');
        TestRunner.assertHasProperty(report, 'maxVelocity', '报告应有最大速度');
        TestRunner.assertHasProperty(report, 'collisionStats', '报告应有碰撞统计');
        TestRunner.assertHasProperty(report, 'branches', '报告应有分支统计');
    });

    console.log('\n💾 阶段 3: 数据库存储测试');
    console.log('-'.repeat(70));

    TestRunner.test('存储坡度参数', async () => {
        const stability = FailureModule.calculateShearStability(40, 250, 10);
        
        const result = await new Promise((resolve, reject) => {
            db.run(
                `INSERT INTO slope_params (slope_angle, snow_density, temp_gradient, stability_factor) 
                 VALUES (?, ?, ?, ?)`,
                [40, 250, 10, stability.stabilityFactor],
                function(err) {
                    if (err) reject(err);
                    else resolve({ lastID: this.lastID });
                }
            );
        });
        
        TestRunner.assertGreaterThan(result.lastID, 0, '应返回有效ID');
    });

    TestRunner.test('存储雪崩主记录', async () => {
        const state = MotionModule.getSimulationState();
        
        const result = await new Promise((resolve, reject) => {
            db.run(
                `INSERT INTO avalanche_records 
                 (slope_param_id, trigger_position, total_distance, max_velocity, 
                  avg_velocity, total_frames, total_particles, stopped_particles, path_data) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    1, 
                    state.triggerPosition, 
                    state.totalDistance, 
                    state.maxVelocity,
                    state.avgVelocity,
                    state.currentFrame,
                    state.particles.length,
                    state.particles.filter(p => p.stopped).length,
                    JSON.stringify(state.pathData)
                ],
                function(err) {
                    if (err) reject(err);
                    else resolve({ lastID: this.lastID });
                }
            );
        });
        
        TestRunner.assertGreaterThan(result.lastID, 0, '应返回有效ID');
    });

    TestRunner.test('存储分支数据', async () => {
        const state = MotionModule.getSimulationState();
        const recordId = 2;
        
        for (const branch of state.branches) {
            await new Promise((resolve, reject) => {
                db.run(
                    `INSERT INTO avalanche_branches 
                     (avalanche_record_id, branch_index, color, max_velocity, avg_velocity, particle_count, path_data) 
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        recordId,
                        branch.id,
                        branch.color,
                        branch.maxVelocity,
                        branch.avgVelocity || 0,
                        branch.pathData.length > 0 ? branch.pathData[branch.pathData.length - 1].particleCount : 0,
                        JSON.stringify(branch.pathData)
                    ],
                    function(err) {
                        if (err) reject(err);
                        else resolve();
                    }
                );
            });
        }
        
        const branchCount = await new Promise((resolve, reject) => {
            db.get('SELECT COUNT(*) as count FROM avalanche_branches WHERE avalanche_record_id = ?', 
                [recordId], (err, row) => {
                if (err) reject(err);
                else resolve(row.count);
            });
        });
        
        TestRunner.assertEqual(branchCount, 3, '应存储3个分支');
    });

    TestRunner.test('查询记录应包含分支计数', async () => {
        const records = await new Promise((resolve, reject) => {
            db.all(`
                SELECT ar.*, sp.slope_angle, sp.snow_density,
                       (SELECT COUNT(*) FROM avalanche_branches ab WHERE ab.avalanche_record_id = ar.id) as branch_count
                FROM avalanche_records ar
                JOIN slope_params sp ON ar.slope_param_id = sp.id
                ORDER BY ar.created_at DESC LIMIT 10
            `, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
        
        TestRunner.assertGreaterThan(records.length, 0, '应查询到记录');
        TestRunner.assertEqual(records[0].branch_count, 3, '应包含分支计数');
    });

    TestRunner.test('查询单条记录详情（含分支）', async () => {
        const record = await new Promise((resolve, reject) => {
            db.get('SELECT * FROM avalanche_records WHERE id = ?', [2], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
        
        const branches = await new Promise((resolve, reject) => {
            db.all('SELECT * FROM avalanche_branches WHERE avalanche_record_id = ? ORDER BY branch_index', 
                [2], (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows);
                });
        });
        
        TestRunner.assertTrue(record !== undefined, '应查询到主记录');
        TestRunner.assertEqual(branches.length, 3, '应查询到3个分支');
        
        branches.forEach(branch => {
            const pathData = JSON.parse(branch.path_data);
            TestRunner.assertGreaterThan(pathData.length, 0, '分支应有轨迹数据');
        });
    });

    console.log('\n📦 阶段 4: 模块间数据一致性测试');
    console.log('-'.repeat(70));

    TestRunner.test('粒子在破坏模块输出格式兼容', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        
        TestRunner.assertGreaterThan(particleData.particles.length, 0, '破坏模块应输出粒子');
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        const initResult = MotionModule.initializeSimulation(fullData, startX, startY, 40);
        TestRunner.assertTrue(initResult.success, '运动模块应能接收破坏模块数据');
    });

    TestRunner.test('粒子ID在模块间保持一致', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, startX, startY, 40);
        const state = MotionModule.getSimulationState();
        
        TestRunner.assertEqual(
            particleData.particles[0].id, state.particles[0].id, 
            '首个粒子ID应一致'
        );
    });

    TestRunner.test('分支ID在模块间保持一致', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, slopeLength);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, startX, startY, 40);
        const state = MotionModule.getSimulationState();
        
        for (let i = 0; i < 3; i++) {
            TestRunner.assertEqual(
                particleData.branches[i].id, 
                state.branches[i].id, 
                '分支' + i + 'ID应一致'
            );
            TestRunner.assertEqual(
                particleData.branches[i].color, 
                state.branches[i].color, 
                '分支' + i + '颜色应一致'
            );
        }
    });

    console.log('\n🏁 阶段 5: 完整流程模拟');
    console.log('-'.repeat(70));

    TestRunner.test('完整模拟流程（从破坏到运动结束', () => {
        const failureData = FailureModule.calculateFailureSurface(45, 260, 12, slopeLength);
        TestRunner.assertTrue(failureData.hasFailure, '应触发破坏');
        
        const particleData = FailureModule.generateParticleInitialConditions(failureData, startX, startY);
        TestRunner.assertGreaterThan(particleData.totalParticles, 100, '应生成粒子');
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, startX, startY, 45);
        MotionModule.startSimulation();
        
        let frameCount = 0;
        const maxFrames = 200;
        let continueSim = true;
        
        while (continueSim && frameCount < maxFrames) {
            continueSim = MotionModule.updateSimulationFrame();
            frameCount++;
        }
        
        TestRunner.assertGreaterThan(frameCount, 10, '应运行足够帧数');
        
        const finalState = MotionModule.getSimulationState();
        TestRunner.assertGreaterThan(finalState.totalDistance, 0, '应有滑行距离');
        TestRunner.assertGreaterThan(finalState.maxVelocity, 0, '应有最大速度');
        
        const report = MotionModule.generateSimulationReport();
        TestRunner.assertGreaterThan(report.totalFrames, frameCount - 10, '报告帧数应匹配');
    });

    console.log('\n' + '='.repeat(70));
    console.log('🧪 端到端集成测试完成');
    console.log('='.repeat(70));

    const { totalTests, passedTests, failedTests } = TestRunner.summary();
    
    db.close();
    setTimeout(() => {
        try {
            cleanUpTestDb();
        } catch (e) {
            // ignore cleanup error
        }
    }, 100);
    
    const passRate = ((passedTests / totalTests) * 100).toFixed(1);
    console.log('\n✅ 测试通过: ' + passedTests + '/' + totalTests + ' (' + passRate + '%)');
    
    if (failedTests > 0) {
        console.log('❌ 失败测试: ' + failedTests + ' 个');
        process.exit(1);
    } else {
        console.log('🎉 所有测试通过!');
        process.exit(0);
    }
})().catch(err => {
    console.error('\n❌ 测试执行出错:', err);
    process.exit(1);
});
