const fs = require('fs');
const path = require('path');
const TestRunner = require('./testFramework');

async function main() {
    console.log('\n' + '='.repeat(70));
    console.log('🏗️  雪崩模拟模块化架构 - 完整测试套件');
    console.log('='.repeat(70) + '\n');
    
    console.log('📁 项目结构验证:');
    const modulesDir = path.join(__dirname, '../public/modules');
    const moduleFiles = ['FailureModule.js', 'MotionModule.js', 'AvalancheSim.js'];
    
    moduleFiles.forEach(file => {
        const filePath = path.join(modulesDir, file);
        const exists = fs.existsSync(filePath);
        console.log(`  ${exists ? '✅' : '❌'} ${file}`);
    });
    
    console.log('');
    console.log('='.repeat(70));
    console.log('🧪 开始运行模块测试');
    console.log('='.repeat(70) + '\n');
    
    const FailureModule = require('../public/modules/FailureModule');
    const MotionModule = require('../public/modules/MotionModule');
    const AvalancheSim = require('../public/modules/AvalancheSim');
    
    AvalancheSim.setDependencies(FailureModule, MotionModule);
    
    const runner = new TestRunner();
    
    runFailureModuleTests(runner, FailureModule);
    runMotionModuleTests(runner, FailureModule, MotionModule);
    runIntegrationTests(runner, FailureModule, MotionModule, AvalancheSim);
    
    await runner.run();
    
    console.log('\n' + '='.repeat(70));
    console.log('📋 架构说明');
    console.log('='.repeat(70));
    console.log('');
    console.log('  ┌─────────────────────────────────────────────────────────┐');
    console.log('  │                    主程序 (simulation.js)                 │');
    console.log('  │                    UI渲染、事件处理、协调                   │');
    console.log('  └─────────────────────┬───────────────────────────────────┘');
    console.log('                        │');
    console.log('              ┌─────────┴─────────┐');
    console.log('              ↓                   ↓');
    console.log('  ┌───────────────────┐   ┌───────────────────┐');
    console.log('  │  FailureModule    │   │   MotionModule    │');
    console.log('  │  破坏准则模块     │   │  运动模拟模块     │');
    console.log('  │  - 稳定性计算     │   │  - 粒子物理引擎   │');
    console.log('  │  - 临界角计算     │   │  - 地形碰撞检测   │');
    console.log('  │  - 破裂面计算     │   │  - 轨迹记录       │');
    console.log('  │  - 粒子生成       │   │  - 结果报告       │');
    console.log('  └────────┬──────────┘   └─────────┬─────────┘');
    console.log('           │                         │');
    console.log('           └──────────┬──────────────┘');
    console.log('                      ↓');
    console.log('         ┌───────────────────────────┐');
    console.log('         │      AvalancheSim         │');
    console.log('         │      协调器模块           │');
    console.log('         │  - 依赖注入              │');
    console.log('         │  - 完整流程编排          │');
    console.log('         └───────────────────────────┘');
    console.log('');
    console.log('  模块间数据传递:');
    console.log('  FailureModule → {failureSurface, releasedSnow, particles, branches} → MotionModule');
    console.log('');
    console.log('='.repeat(70));
}

function runFailureModuleTests(runner, FailureModule) {
    runner.describe('📐 1. FailureModule - 破坏准则模块测试', () => {
        runner.it('应正确计算稳定性系数', () => {
            const result = FailureModule.calculateShearStability(35, 250, 8);
            runner.assertTrue(result.stabilityFactor > 0);
            runner.assertTrue(typeof result.isStable === 'boolean');
        });

        runner.it('坡度<5°时应返回稳定状态（平地雪崩防护）', () => {
            const result = FailureModule.calculateShearStability(3, 250, 8);
            runner.assertEqual(result.stabilityFactor, Infinity);
            runner.assertTrue(result.isStable);
        });

        runner.it('应正确计算临界破坏角度', () => {
            const criticalAngle = FailureModule.calculateCriticalAngle(250, 8);
            runner.assertGreaterThan(criticalAngle, 20);
            runner.assertLessThan(criticalAngle, 45);
        });

        runner.it('计算破坏面应包含完整信息', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            runner.assertTrue(failureData.hasFailure);
            runner.assertHasProperty(failureData, 'failureSurface');
            runner.assertHasProperty(failureData, 'releasedSnow');
            runner.assertHasProperty(failureData, 'initialConditions');
        });

        runner.it('破坏面应包含分段信息', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            runner.assertGreaterThan(failureData.failureSurface.segments.length, 0);
        });

        runner.it('释放雪量应包含质量、体积等信息', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            runner.assertGreaterThan(failureData.releasedSnow.totalMass, 0);
            runner.assertGreaterThan(failureData.releasedSnow.estimatedParticles, 0);
        });

        runner.it('粒子生成应包含正确数量和属性', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
            
            runner.assertGreaterThan(particleData.totalParticles, 100);
            runner.assertEqual(particleData.branchCount, 3);
            
            const sampleParticle = particleData.particles[0];
            runner.assertHasProperty(sampleParticle, 'id');
            runner.assertHasProperty(sampleParticle, 'branchId');
            runner.assertHasProperty(sampleParticle, 'x');
            runner.assertHasProperty(sampleParticle, 'y');
            runner.assertHasProperty(sampleParticle, 'mass');
        });

        runner.it('稳定条件下不应触发破坏', () => {
            const failureData = FailureModule.calculateFailureSurface(25, 250, 0, 600);
            runner.assertFalse(failureData.hasFailure);
        });
    });
}

function runMotionModuleTests(runner, FailureModule, MotionModule) {
    runner.describe('🚀 2. MotionModule - 运动模拟模块测试', () => {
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
            runner.assertTrue(initResult.success);
            runner.assertEqual(initResult.particleCount, particleData.totalParticles);
        });

        runner.it('应启动模拟并更新状态', () => {
            const started = MotionModule.startSimulation();
            runner.assertTrue(started);
            
            const stateBefore = MotionModule.getSimulationState();
            const initialX = stateBefore.particles[0].x;
            
            MotionModule.updateSimulationFrame();
            
            const stateAfter = MotionModule.getSimulationState();
            runner.assertGreaterThan(stateAfter.particles[0].x, initialX);
        });

        runner.it('速度应随时间增加（重力作用）', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
            const fullData = {...failureData, particles: particleData.particles, branches: particleData.branches, triggerPosition: particleData.triggerPosition};
            
            MotionModule.initializeSimulation(fullData, 100, 500, 40);
            MotionModule.startSimulation();
            
            const vel0 = Math.hypot(MotionModule.getSimulationState().particles[0].vx, 
                                    MotionModule.getSimulationState().particles[0].vy);
            
            for (let i = 0; i < 10; i++) MotionModule.updateSimulationFrame();
            
            const vel10 = Math.hypot(MotionModule.getSimulationState().particles[0].vx, 
                                     MotionModule.getSimulationState().particles[0].vy);
            
            runner.assertGreaterThan(vel10, vel0);
        });

        runner.it('应记录分支轨迹数据', () => {
            const state = MotionModule.getSimulationState();
            const branchWithData = state.branches.find(b => b.pathData.length > 0);
            runner.assertTrue(branchWithData !== undefined);
        });

        runner.it('地形高度计算应区分坡面、过渡区和平地', () => {
            const slopeResult = MotionModule.calculateTerrainHeight(300);
            runner.assertEqual(slopeResult.terrainType, 'slope');
            
            const transitionResult = MotionModule.calculateTerrainHeight(575);
            runner.assertEqual(transitionResult.terrainType, 'transition');
            
            const flatResult = MotionModule.calculateTerrainHeight(700);
            runner.assertEqual(flatResult.terrainType, 'flat');
        });

        runner.it('生成报告应包含完整统计信息', () => {
            const report = MotionModule.generateSimulationReport();
            runner.assertGreaterThan(report.totalParticles, 0);
            runner.assertHasProperty(report, 'activeParticles');
            runner.assertHasProperty(report, 'maxVelocity');
            runner.assertHasProperty(report, 'branches');
        });
    });
}

function runIntegrationTests(runner, FailureModule, MotionModule, AvalancheSim) {
    runner.describe('🔗 3. 模块接口与集成测试', () => {
        runner.it('FailureModule输出应与MotionModule输入格式兼容', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
            
            const fullData = {
                ...failureData,
                particles: particleData.particles,
                branches: particleData.branches,
                triggerPosition: particleData.triggerPosition
            };
            
            const initResult = MotionModule.initializeSimulation(fullData, 100, 500, 40);
            runner.assertTrue(initResult.success);
        });

        runner.it('粒子数据在两个模块间格式一致', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
            const fullData = {...failureData, particles: particleData.particles, branches: particleData.branches, triggerPosition: particleData.triggerPosition};
            
            MotionModule.initializeSimulation(fullData, 100, 500, 40);
            const state = MotionModule.getSimulationState();
            
            runner.assertEqual(particleData.particles[0].id, state.particles[0].id);
            runner.assertEqual(particleData.particles[0].branchId, state.particles[0].branchId);
        });

        runner.it('分支数据在两个模块间格式一致', () => {
            const failureData = FailureModule.calculateFailureSurface(40, 250, 10, 600);
            const particleData = FailureModule.generateParticleInitialConditions(failureData, 100, 500);
            const fullData = {...failureData, particles: particleData.particles, branches: particleData.branches, triggerPosition: particleData.triggerPosition};
            
            MotionModule.initializeSimulation(fullData, 100, 500, 40);
            const state = MotionModule.getSimulationState();
            
            for (let i = 0; i < 3; i++) {
                runner.assertEqual(particleData.branches[i].id, state.branches[i].id);
                runner.assertEqual(particleData.branches[i].color, state.branches[i].color);
            }
        });

        runner.it('AvalancheSim应能完成完整流程', () => {
            const result = AvalancheSim.runFullSimulation(40, 250, 10, 100, 500, 600);
            runner.assertTrue(result.success);
            runner.assertEqual(result.stage, 'complete');
            runner.assertHasProperty(result, 'failureData');
            runner.assertHasProperty(result, 'particleData');
            runner.assertHasProperty(result, 'finalState');
            runner.assertHasProperty(result, 'simulationReport');
        });

        runner.it('稳定条件下应在破坏阶段正确终止', () => {
            const result = AvalancheSim.runFullSimulation(25, 250, 0, 100, 500, 600);
            runner.assertFalse(result.success);
            runner.assertEqual(result.stage, 'failure');
        });

        runner.it('应能独立计算稳定性信息', () => {
            const stability = AvalancheSim.getStabilityInfo(40, 250, 10);
            runner.assertHasProperty(stability, 'stabilityFactor');
            runner.assertHasProperty(stability, 'isStable');
        });
    });
}

main().catch(console.error);
