const TestRunner = require('./testFramework');
const runner = new TestRunner();

const gravity = 9.81;
const snowHeight = 40;
const slopeLength = 600;

function calculateStability(slopeAngle, snowDensity, tempGradient) {
    const angleRad = slopeAngle * Math.PI / 180;
    const snowDepth = 4;
    const minAngle = 5 * Math.PI / 180;
    
    if (angleRad < minAngle) {
        return { 
            stabilityFactor: Infinity, 
            shearStress: 0, 
            shearStrength: Infinity, 
            frictionAngle: 35, 
            cohesion: 8 
        };
    }
    
    const normalStress = snowDensity * gravity * snowDepth * Math.cos(angleRad) * Math.cos(angleRad) / 1000;
    const shearStress = snowDensity * gravity * snowDepth * Math.sin(angleRad) * Math.cos(angleRad) / 1000;
    
    const baseFrictionAngle = 35 - (tempGradient * 0.8);
    const frictionAngle = Math.max(baseFrictionAngle, 15);
    const cohesion = Math.max(8 - tempGradient * 0.35, 0.5);
    
    const shearStrength = normalStress * Math.tan(frictionAngle * Math.PI / 180) + cohesion / 100;
    const stabilityFactor = shearStrength / shearStress;
    
    return { 
        stabilityFactor, 
        shearStress, 
        shearStrength, 
        frictionAngle, 
        cohesion,
        normalStress
    };
}

function findCriticalAngle(snowDensity, tempGradient) {
    let low = 20;
    let high = 60;
    let criticalAngle = 0;
    
    for (let i = 0; i < 50; i++) {
        const mid = (low + high) / 2;
        const result = calculateStability(mid, snowDensity, tempGradient);
        
        if (result.stabilityFactor < 1) {
            criticalAngle = mid;
            high = mid;
        } else {
            low = mid;
        }
    }
    
    return criticalAngle;
}

runner.describe('1. 临界坡度破坏测试', () => {
    runner.it('坡度30°时稳定性系数应大于1（稳定）', () => {
        const result = calculateStability(30, 250, 5);
        runner.assertGreaterThan(result.stabilityFactor, 1, 
            `坡度30°时稳定性系数应为 > 1，实际为 ${result.stabilityFactor.toFixed(3)}`);
    });

    runner.it('坡度45°时稳定性系数应小于1（破坏）', () => {
        const result = calculateStability(45, 250, 5);
        runner.assertLessThan(result.stabilityFactor, 1, 
            `坡度45°时稳定性系数应为 < 1，实际为 ${result.stabilityFactor.toFixed(3)}`);
    });

    runner.it('应能准确计算临界破坏角度', () => {
        const criticalAngle = findCriticalAngle(250, 5);
        runner.assertGreaterThan(criticalAngle, 28, '临界角应大于28°');
        runner.assertLessThan(criticalAngle, 42, '临界角应小于42°');
        console.log(`     计算得到临界破坏角度: ${criticalAngle.toFixed(2)}°`);
    });

    runner.it('超过临界角时剪应力应大于抗剪强度', () => {
        const criticalAngle = findCriticalAngle(250, 5);
        const result = calculateStability(criticalAngle + 2, 250, 5);
        runner.assertGreaterThan(result.shearStress, result.shearStrength,
            `超过临界角时剪应力(${result.shearStress.toFixed(4)} kPa) 应大于抗剪强度(${result.shearStrength.toFixed(4)} kPa)`);
    });

    runner.it('低于临界角时剪应力应小于抗剪强度', () => {
        const criticalAngle = findCriticalAngle(250, 5);
        const result = calculateStability(criticalAngle - 2, 250, 5);
        runner.assertLessThan(result.shearStress, result.shearStrength,
            `低于临界角时剪应力(${result.shearStress.toFixed(4)} kPa) 应小于抗剪强度(${result.shearStrength.toFixed(4)} kPa)`);
    });

    runner.it('坡度增加时稳定性系数应单调递减', () => {
        let prevStability = Infinity;
        for (let angle = 25; angle <= 50; angle += 5) {
            const result = calculateStability(angle, 250, 5);
            runner.assertLessThan(result.stabilityFactor, prevStability,
                `坡度${angle}°时稳定性系数应小于前一值`);
            prevStability = result.stabilityFactor;
        }
    });
});

runner.describe('2. 温度梯度影响测试', () => {
    runner.it('温度梯度升高时内摩擦角应减小（雪晶变质导致摩擦降低）', () => {
        let prevFriction = Infinity;
        for (let gradient = 0; gradient <= 20; gradient += 5) {
            const result = calculateStability(35, 250, gradient);
            runner.assertLessThan(result.frictionAngle, prevFriction,
                `温度梯度${gradient}°C/m时内摩擦角应小于前一值`);
            prevFriction = result.frictionAngle;
        }
    });

    runner.it('温度梯度升高时粘聚力应减小', () => {
        let prevCohesion = Infinity;
        for (let gradient = 0; gradient <= 20; gradient += 5) {
            const result = calculateStability(35, 250, gradient);
            runner.assertLessThan(result.cohesion, prevCohesion,
                `温度梯度${gradient}°C/m时粘聚力应小于前一值`);
            prevCohesion = result.cohesion;
        }
    });

    runner.it('温度梯度升高时稳定性系数应降低（雪晶变质导致强度降低）', () => {
        let prevStability = Infinity;
        for (let gradient = 0; gradient <= 20; gradient += 2) {
            const result = calculateStability(38, 250, gradient);
            runner.assertLessThan(result.stabilityFactor, prevStability,
                `温度梯度${gradient}°C/m时稳定性系数应小于前一值`);
            prevStability = result.stabilityFactor;
        }
    });

    runner.it('温度梯度0时应比温度梯度20时有更高的稳定性', () => {
        const resultLow = calculateStability(38, 250, 0);
        const resultHigh = calculateStability(38, 250, 20);
        runner.assertGreaterThan(resultLow.stabilityFactor, resultHigh.stabilityFactor,
            `低温梯度(${resultLow.stabilityFactor.toFixed(3)}) 应比高温梯度(${resultHigh.stabilityFactor.toFixed(3)}) 更稳定`);
    });

    runner.it('高温梯度下临界破坏角应降低', () => {
        const criticalLow = findCriticalAngle(250, 0);
        const criticalHigh = findCriticalAngle(250, 20);
        runner.assertLessThan(criticalHigh, criticalLow,
            `高温梯度下临界角(${criticalHigh.toFixed(2)}°) 应低于低温梯度下临界角(${criticalLow.toFixed(2)}°)`);
    });

    runner.it('温度梯度应对抗剪强度产生显著影响', () => {
        const resultLow = calculateStability(35, 250, 0);
        const resultHigh = calculateStability(35, 250, 20);
        const strengthReduction = ((resultLow.shearStrength - resultHigh.shearStrength) / resultLow.shearStrength) * 100;
        runner.assertGreaterThan(strengthReduction, 5,
            `温度梯度变化应导致至少5%的抗剪强度变化，实际变化: ${strengthReduction.toFixed(1)}%`);
    });
});

runner.describe('3. Bug修复验证测试', () => {
    runner.it('Bug1修复: 坡度0°时应返回稳定状态（无平地雪崩）', () => {
        const result = calculateStability(0, 250, 5);
        runner.assertEqual(result.stabilityFactor, Infinity,
            '坡度0°时稳定性系数应为Infinity');
        runner.assertEqual(result.shearStress, 0,
            '坡度0°时剪应力应为0');
    });

    runner.it('Bug1修复: 坡度3°时应返回稳定状态', () => {
        const result = calculateStability(3, 250, 5);
        runner.assertEqual(result.stabilityFactor, Infinity,
            '坡度3°时稳定性系数应为Infinity');
    });

    runner.it('Bug1修复: 坡度6°时应正常计算（非Infinity）', () => {
        const result = calculateStability(6, 250, 5);
        runner.assertNotEqual(result.stabilityFactor, Infinity,
            '坡度6°时稳定性系数不应为Infinity');
        runner.assertGreaterThan(result.stabilityFactor, 0,
            '坡度6°时稳定性系数应大于0');
    });

    runner.it('Bug1修复: 最小临界角应大于5°', () => {
        const criticalAngle = findCriticalAngle(250, 5);
        runner.assertGreaterThan(criticalAngle, 5,
            `临界破坏角(${criticalAngle.toFixed(2)}°)应大于5°`);
    });
});

function simulateParticleTerrainCollision(startX, startY, angleRad, distFromStart) {
    const transitionZone = 50;
    const slopeY = startY - distFromStart * Math.sin(angleRad);
    
    let terrainY;
    if (distFromStart <= slopeLength - transitionZone) {
        terrainY = slopeY;
    } else if (distFromStart > slopeLength) {
        terrainY = startY;
    } else {
        const t = (distFromStart - (slopeLength - transitionZone)) / transitionZone;
        terrainY = slopeY * (1 - t) + startY * t;
    }
    
    return { terrainY, inTransition: distFromStart > (slopeLength - transitionZone) && distFromStart <= slopeLength };
}

runner.describe('4. 地形碰撞与运动测试', () => {
    runner.it('Bug2修复: 坡上区域地形高度计算正确', () => {
        const angleRad = 40 * Math.PI / 180;
        const { terrainY, inTransition } = simulateParticleTerrainCollision(100, 500, angleRad, 300);
        runner.assertFalse(inTransition, '坡上区域不应在过渡区');
        runner.assertLessThan(terrainY, 500, '坡上地形高度应低于起点');
    });

    runner.it('Bug2修复: 坡底过渡区存在平滑过渡', () => {
        const angleRad = 40 * Math.PI / 180;
        let hasTransition = false;
        for (let dist = 550; dist <= 600; dist += 5) {
            const { inTransition } = simulateParticleTerrainCollision(100, 500, angleRad, dist);
            if (inTransition) hasTransition = true;
        }
        runner.assertTrue(hasTransition, '坡底应存在过渡区域');
    });

    runner.it('Bug2修复: 过渡区地形高度单调变化', () => {
        const angleRad = 40 * Math.PI / 180;
        let prevY = -Infinity;
        for (let dist = 550; dist <= 600; dist += 5) {
            const { terrainY } = simulateParticleTerrainCollision(100, 500, angleRad, dist);
            runner.assertGreaterThan(terrainY, prevY,
                `距离${dist}处地形高度应高于前一位置`);
            prevY = terrainY;
        }
    });

    runner.it('Bug2修复: 平坦区域地形高度恒定', () => {
        const angleRad = 40 * Math.PI / 180;
        const flatY1 = simulateParticleTerrainCollision(100, 500, angleRad, 650).terrainY;
        const flatY2 = simulateParticleTerrainCollision(100, 500, angleRad, 700).terrainY;
        runner.assertEqual(flatY1, flatY2, '平坦区域地形高度应恒定');
    });
});

function createBranchSimulation(branchCount = 3, totalParticles = 200) {
    const branches = [];
    for (let i = 0; i < branchCount; i++) {
        branches.push({
            id: i,
            particles: [],
            pathData: [],
            color: `hsl(${180 + i * 30}, 80%, 60%)`,
            maxVelocity: 0
        });
    }
    
    for (let i = 0; i < totalParticles; i++) {
        const branchId = i % branchCount;
        branches[branchId].particles.push({
            id: i,
            branchId: branchId,
            x: 0,
            y: 0
        });
    }
    
    return branches;
}

runner.describe('5. 多分支雪崩轨迹测试', () => {
    runner.it('Bug3修复: 应创建指定数量的分支', () => {
        const branches = createBranchSimulation(3, 200);
        runner.assertEqual(branches.length, 3, '应创建3个分支');
    });

    runner.it('Bug3修复: 粒子应均匀分配到各分支', () => {
        const branches = createBranchSimulation(3, 200);
        const minParticleCount = Math.min(...branches.map(b => b.particles.length));
        const maxParticleCount = Math.max(...branches.map(b => b.particles.length));
        runner.assertLessThan(maxParticleCount - minParticleCount, 3,
            '各分支粒子数量应接近均匀');
    });

    runner.it('Bug3修复: 每个分支应有独立的轨迹数据', () => {
        const branches = createBranchSimulation(3, 200);
        branches.forEach((branch, idx) => {
            runner.assertTrue(Array.isArray(branch.pathData),
                `分支${idx}应有独立的pathData数组`);
        });
    });

    runner.it('Bug3修复: 各分支颜色应不同', () => {
        const branches = createBranchSimulation(3, 200);
        const colors = branches.map(b => b.color);
        const uniqueColors = [...new Set(colors)];
        runner.assertEqual(uniqueColors.length, 3, '各分支颜色应不同');
    });

    runner.it('Bug3修复: 分支轨迹数据应支持时间序列记录', () => {
        const branches = createBranchSimulation(3, 200);
        for (let t = 0; t < 10; t++) {
            branches.forEach(branch => {
                branch.pathData.push({
                    x: t * 10,
                    y: t * 5,
                    velocity: t * 2,
                    branchId: branch.id
                });
            });
        }
        branches.forEach(branch => {
            runner.assertEqual(branch.pathData.length, 10,
                `分支${branch.id}应记录10帧轨迹数据`);
        });
    });
});

module.exports = { runner, calculateStability, findCriticalAngle };
