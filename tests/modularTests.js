const TestRunner = require('./testFramework');
const FailureModule = require('../public/modules/FailureModule');
const MotionModule = require('../public/modules/MotionModule');
const AvalancheSim = require('../public/modules/AvalancheSim');

const runner = new TestRunner();

runner.describe('1. FailureModule 单元测试', () => {
    runner.it('应正确计算稳定性系数', () => {
        const result = FailureModule.calculateShearStability(35, 250, 8);
        runner.assertTrue(result.stabilityFactor > 0, '稳定性系数应大于0');
        runner.assertTrue(typeof result.isStable === 'boolean', 'isStable应为布尔值');
    });

    runner.it('坡度<5°时应返回稳定状态（平地雪崩防护）', () => {
        const result = FailureModule.calculateShearStability(3, 250, 8);
        runner.assertEqual(result.stabilityFactor, Infinity, '坡度<5°时稳定性系数应为Infinity');
        runner.assertTrue(result.isStable, '坡度<5°时应稳定');
    });

    runner.it('应正确计算临界破坏角度', () => {
        const criticalAngle = FailureModule.calculateCriticalAngle(250, 8);
        runner.assertGreaterThan(criticalAngle, 20, '临界角应大于20°');
        runner.assertLessThan(criticalAngle, 45, '临界角应小于45°');
    });

    runner.it('计算破坏面应包含完整信息', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        runner.assertTrue(failureData.hasFailure, '不稳定条件下应发生破坏');
        runner.assertHasProperty(failureData, 'failureSurface', '应包含破裂面数据');
        runner.assertHasProperty(failureData, 'releasedSnow', '应包含释放雪量数据');
        runner.assertHasProperty(failureData, 'initialConditions', '应包含初始条件');
    });

    runner.it('破坏面应包含分段信息', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        runner.assertGreaterThan(failureData.failureSurface.segments.length, 0, '应至少有一个分段');
        failureData.failureSurface.segments.forEach(seg => {
            runner.assertHasProperty(seg, 'startDist', '分段应有起始距离');
            runner.assertHasProperty(seg, 'estimatedParticles', '分段应有估计粒子数');
        });
    });

    runner.it('释放雪量应包含质量、体积等信息', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        runner.assertGreaterThan(failureData.releasedSnow.totalMass, 0, '释放质量应大于0');
        runner.assertGreaterThan(failureData.releasedSnow.estimatedParticles, 0, '粒子数应大于0');
    });
});

runner.describe('2. FailureModule 粒子生成测试', () => {
    runner.it('应生成正确数量的粒子', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        runner.assertGreaterThan(particleData.totalParticles, 100, '应至少生成100个粒子');
        runner.assertEqual(particleData.branchCount, 3, '应生成3个分支');
    });

    runner.it('每个粒子应包含完整属性', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const sampleParticle = particleData.particles[0];
        runner.assertHasProperty(sampleParticle, 'id', '粒子应有id');
        runner.assertHasProperty(sampleParticle, 'branchId', '粒子应有branchId');
        runner.assertHasProperty(sampleParticle, 'x', '粒子应有x坐标');
        runner.assertHasProperty(sampleParticle, 'y', '粒子应有y坐标');
        runner.assertHasProperty(sampleParticle, 'mass', '粒子应有质量');
        runner.assertHasProperty(sampleParticle, 'size', '粒子应有大小');
    });

    runner.it('分支应包含正确的粒子ID', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        particleData.branches.forEach(branch => {
            runner.assertGreaterThan(branch.particleIds.length, 0, '每个分支至少应有一个粒子');
            runner.assertHasProperty(branch, 'color', '分支应有颜色');
        });
    });

    runner.it('稳定条件下不应生成粒子', () => {
        const failureData = FailureModule.calculateFailureSurface(25, 250, 0, 600);
        runner.assertFalse(failureData.hasFailure, '坡度25°时应稳定');
    });
});

runner.describe('3. MotionModule 初始化测试', () => {
    runner.it('应正确初始化模拟状态', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        const initResult = MotionModule.initializeSimulation(fullData, 100, 500, 40);
        runner.assertTrue(initResult.success, '初始化应成功');
        runner.assertEqual(initResult.particleCount, particleData.totalParticles, '粒子数应匹配');
        runner.assertEqual(initResult.branchCount, 3, '分支数应匹配');
    });

    runner.it('无效数据应初始化失败', () => {
        const initResult = MotionModule.initializeSimulation(null, 100, 500, 40);
        runner.assertFalse(initResult.success, '无效数据应初始化失败');
    });
});

runner.describe('4. MotionModule 物理模拟测试', () => {
    let state;

    runner.it('应启动模拟', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, 100, 500, 40);
        const started = MotionModule.startSimulation();
        runner.assertTrue(started, '模拟应启动成功');
    });

    runner.it('更新一帧后粒子应移动', () => {
        const stateBefore = MotionModule.getSimulationState();
        const initialX = stateBefore.particles[0].x;
        
        MotionModule.updateSimulationFrame();
        
        const stateAfter = MotionModule.getSimulationState();
        const finalX = stateAfter.particles[0].x;
        
        runner.assertGreaterThan(finalX, initialX, '粒子应向右移动（沿山坡向下）');
    });

    runner.it('速度应随时间增加', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, 100, 500, 40);
        MotionModule.startSimulation();
        
        const vel0 = Math.hypot(MotionModule.getSimulationState().particles[0].vx, 
                                MotionModule.getSimulationState().particles[0].vy);
        
        for (let i = 0; i < 10; i++) {
            MotionModule.updateSimulationFrame();
        }
        
        const vel10 = Math.hypot(MotionModule.getSimulationState().particles[0].vx, 
                                 MotionModule.getSimulationState().particles[0].vy);
        
        runner.assertGreaterThan(vel10, vel0, '10帧后速度应增加');
    });

    runner.it('应记录分支轨迹数据', () => {
        const state = MotionModule.getSimulationState();
        const branchWithData = state.branches.find(b => b.pathData.length > 0);
        runner.assertTrue(branchWithData !== undefined, '至少有一个分支应有轨迹数据');
        
        if (branchWithData && branchWithData.pathData.length > 0) {
            const point = branchWithData.pathData[0];
            runner.assertHasProperty(point, 'x', '轨迹点应有x坐标');
            runner.assertHasProperty(point, 'y', '轨迹点应有y坐标');
            runner.assertHasProperty(point, 'velocity', '轨迹点应有速度');
        }
    });

    runner.it('生成报告应包含完整统计信息', () => {
        const report = MotionModule.generateSimulationReport();
        runner.assertGreaterThan(report.totalParticles, 0, '报告应有总粒子数');
        runner.assertHasProperty(report, 'activeParticles', '报告应有活跃粒子数');
        runner.assertHasProperty(report, 'maxVelocity', '报告应有最大速度');
        runner.assertHasProperty(report, 'branches', '报告应有分支数据');
    });
});

runner.describe('5. MotionModule 地形碰撞测试', () => {
    runner.it('地形高度计算应区分坡面和平地', () => {
        const slopeResult = MotionModule.calculateTerrainHeight(300);
        runner.assertEqual(slopeResult.terrainType, 'slope', '距离300应为坡面地形');
        
        const flatResult = MotionModule.calculateTerrainHeight(700);
        runner.assertEqual(flatResult.terrainType, 'flat', '距离700应为平坦地形');
    });

    runner.it('过渡区域应有平滑高度变化', () => {
        const transitionStart = MotionModule.calculateTerrainHeight(550);
        const transitionMid = MotionModule.calculateTerrainHeight(575);
        const transitionEnd = MotionModule.calculateTerrainHeight(600);
        
        runner.assertEqual(transitionStart.terrainType, 'slope', '550应为坡面');
        runner.assertEqual(transitionMid.terrainType, 'transition', '575应为过渡区');
        runner.assertEqual(transitionEnd.terrainType, 'flat', '600应为平地');
    });
});

runner.describe('6. 模块间数据接口兼容性测试', () => {
    runner.it('FailureModule输出应与MotionModule输入格式兼容', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const requiredProps = ['particles', 'branches', 'triggerPosition'];
        requiredProps.forEach(prop => {
            runner.assertTrue(particleData[prop] !== undefined, `particleData应包含${prop}`);
        });
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        const initResult = MotionModule.initializeSimulation(fullData, 100, 500, 40);
        runner.assertTrue(initResult.success, '模块间数据传递应成功');
    });

    runner.it('粒子数据在两个模块间格式一致', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, 100, 500, 40);
        const state = MotionModule.getSimulationState();
        
        const particleFM = particleData.particles[0];
        const particleMM = state.particles[0];
        
        runner.assertEqual(particleFM.id, particleMM.id, '粒子ID应一致');
        runner.assertEqual(particleFM.branchId, particleMM.branchId, '分支ID应一致');
    });

    runner.it('分支数据在两个模块间格式一致', () => {
        const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
        const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
        
        const fullData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };
        
        MotionModule.initializeSimulation(fullData, 100, 500, 40);
        const state = MotionModule.getSimulationState();
        
        for (let i = 0; i < 3; i++) {
            runner.assertEqual(particleData.branches[i].id, state.branches[i].id, `分支${i}ID应一致`);
            runner.assertEqual(particleData.branches[i].color, state.branches[i].color, `分支${i}颜色应一致`);
        }
    });
});

runner.describe('7. AvalancheSim 协调器集成测试', () => {
    runner.it('应能注入并使用依赖模块', () => {
        AvalancheSim.setDependencies(FailureModule, MotionModule);
        runner.assertTrue(true, '依赖注入应成功');
    });

    runner.it('应能计算稳定性信息', () => {
        const stability = AvalancheSim.getStabilityInfo(40, 250, 10);
        runner.assertHasProperty(stability, 'stabilityFactor', '稳定性信息应包含系数');
        runner.assertHasProperty(stability, 'isStable', '稳定性信息应包含稳定标志');
    });

    runner.it('完整流程模拟应返回预期结果结构', () => {
        const result = AvalancheSim.runFullSimulation(40, 250, 10, 100, 500, 600);
        runner.assertTrue(result.success, '完整模拟应成功');
        runner.assertEqual(result.stage, 'complete', '应完成所有阶段');
        runner.assertHasProperty(result, 'failureData', '结果应包含破坏数据');
        runner.assertHasProperty(result, 'particleData', '结果应包含粒子数据');
        runner.assertHasProperty(result, 'finalState', '结果应包含最终状态');
        runner.assertHasProperty(result, 'simulationReport', '结果应包含模拟报告');
    });

    runner.it('稳定条件下应在破坏阶段终止', () => {
        const result = AvalancheSim.runFullSimulation(25, 250, 0, 100, 500, 600);
        runner.assertFalse(result.success, '稳定条件下模拟应失败');
        runner.assertEqual(result.stage, 'failure', '应在破坏阶段终止');
    });
});

(async function runTests() {
    console.log('='.repeat(70));
    console.log('🧪 雪崩模拟模块化架构测试');
    console.log('='.repeat(70));
    console.log('');
    console.log('测试模块:');
    console.log('  - FailureModule (破坏准则模块)');
    console.log('  - MotionModule (运动模拟模块)');
    console.log('  - AvalancheSim (协调器模块)');
    console.log('');
    console.log('='.repeat(70));
    console.log('');
    
    await runner.run();
    
    console.log('');
    console.log('='.repeat(70));
    console.log('🏗️  架构总结');
    console.log('='.repeat(70));
    console.log('');
    console.log('  破坏模块 (FailureModule)');
    console.log('    → 计算稳定性、临界角、破坏面');
    console.log('    → 输出初始条件: 破裂位置、释放质量、粒子分布');
    console.log('');
    console.log('  运动模块 (MotionModule)');
    console.log('    → 读取破坏模块的初始条件');
    console.log('    → 独立执行粒子物理模拟');
    console.log('    → 输出轨迹、速度、堆积数据');
    console.log('');
    console.log('  模块接口:');
    console.log('    FailureModule → [破裂面 + 粒子初始条件] → MotionModule');
    console.log('');
    console.log('  优点:');
    console.log('    ✓ 关注点分离，各自独立开发测试');
    console.log('    ✓ 可替换破坏准则或运动算法而不影响对方');
    console.log('    ✓ 接口标准化，数据传递清晰');
    console.log('    ✓ 便于单元测试和集成测试');
    console.log('');
    console.log('='.repeat(70));
})();
