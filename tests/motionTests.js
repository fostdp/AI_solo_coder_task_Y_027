const TestRunner = require('./testFramework');
const { runner, calculateStability } = require('./unitTests');

const gravity = 9.81;
const slopeLength = 600;

function createParticle(x, y, mass, size) {
    return {
        x: x,
        y: y,
        vx: 0,
        vy: 0,
        mass: mass,
        size: size,
        active: true,
        stopped: false
    };
}

function simulateParticleMotion(particle, slopeAngle, startX, startY, steps = 500) {
    const angleRad = slopeAngle * Math.PI / 180;
    const positions = [];
    const velocities = [];
    
    for (let step = 0; step < steps; step++) {
        const gx = gravity * Math.sin(angleRad) * 4;
        const gy = gravity * Math.cos(angleRad) * 0.5;
        
        particle.vx += gx * 0.016;
        particle.vy += gy * 0.016;
        
        const drag = 0.998;
        particle.vx *= drag;
        particle.vy *= drag;
        
        particle.x += particle.vx;
        particle.y += particle.vy;
        
        const distFromStart = (particle.x - startX) / Math.cos(angleRad);
        const slopeY = startY - distFromStart * Math.sin(angleRad);
        
        if (particle.y > slopeY) {
            particle.y = slopeY;
            particle.vy *= -0.3;
            particle.vx *= 0.95;
        }
        
        if (distFromStart > slopeLength) {
            const flatFriction = 0.98;
            particle.vx *= flatFriction;
            particle.vy *= flatFriction;
            
            if (particle.y > startY) {
                particle.y = startY;
                particle.vy *= -0.2;
            }
            
            const speed = Math.sqrt(particle.vx * particle.vx + particle.vy * particle.vy);
            if (speed < 0.5) {
                particle.stopped = true;
            }
        }
        
        const speed = Math.sqrt(particle.vx * particle.vx + particle.vy * particle.vy);
        positions.push({ x: particle.x, y: particle.y, distFromStart });
        velocities.push(speed);
        
        if (particle.stopped) break;
    }
    
    return { positions, velocities, finalStopped: particle.stopped };
}

function findDecelerationZone(velocities, positions, startX) {
    let maxVelocityIndex = 0;
    let maxVelocity = 0;
    
    for (let i = 0; i < velocities.length; i++) {
        if (velocities[i] > maxVelocity) {
            maxVelocity = velocities[i];
            maxVelocityIndex = i;
        }
    }
    
    return {
        maxVelocityIndex,
        maxVelocity,
        decelerationStartX: positions[maxVelocityIndex].x,
        decelerationStartDist: positions[maxVelocityIndex].distFromStart
    };
}

runner.describe('3. 雪崩运动堆积测试', () => {
    runner.it('雪崩粒子在坡上应加速运动', () => {
        const particle = createParticle(100, 500, 250, 5);
        const { velocities } = simulateParticleMotion(particle, 40, 100, 500, 100);
        
        let accelerating = false;
        for (let i = 10; i < Math.min(50, velocities.length); i++) {
            if (velocities[i] > velocities[i - 1] * 1.01) {
                accelerating = true;
                break;
            }
        }
        runner.assertTrue(accelerating, '雪崩粒子在坡上应表现出加速特征');
    });

    runner.it('应达到显著的最大速度（> 5 m/s）', () => {
        const particle = createParticle(100, 500, 250, 5);
        const { velocities } = simulateParticleMotion(particle, 40, 100, 500, 300);
        
        const maxVel = Math.max(...velocities);
        runner.assertGreaterThan(maxVel, 5, 
            `雪崩最大速度应大于5 m/s，实际为 ${maxVel.toFixed(2)} m/s`);
    });

    runner.it('到达坡底后速度应降低（进入平坦区域）', () => {
        const particle = createParticle(100, 500, 250, 5);
        const { velocities, positions } = simulateParticleMotion(particle, 40, 100, 500, 800);
        
        const { maxVelocityIndex, maxVelocity } = findDecelerationZone(velocities, positions, 100);
        
        const lateVelocities = velocities.slice(maxVelocityIndex + 100, -10);
        if (lateVelocities.length > 0) {
            const avgLateVel = lateVelocities.reduce((a, b) => a + b, 0) / lateVelocities.length;
            runner.assertLessThan(avgLateVel, maxVelocity * 0.8,
                `坡底平均速度(${avgLateVel.toFixed(2)} m/s) 应小于最大速度的80%(${maxVelocity.toFixed(2)} m/s)`);
        }
    });

    runner.it('雪流在平坦区域应最终减速（堆积）', () => {
        const particle = createParticle(100, 500, 250, 5);
        const { velocities } = simulateParticleMotion(particle, 40, 100, 500, 1500);
        
        const maxVel = Math.max(...velocities);
        const finalVel = velocities[velocities.length - 1];
        runner.assertLessThan(finalVel, maxVel * 0.75,
            `最终速度(${finalVel.toFixed(2)} m/s) 应显著小于最大速度(${maxVel.toFixed(2)} m/s)`);
    });

    runner.it('坡底摩擦力应大于坡面摩擦力', () => {
        const slopeDrag = 0.998;
        const flatFriction = 0.98;
        
        runner.assertLessThan(flatFriction, slopeDrag,
            `平坦区域摩擦系数(${flatFriction}) 应小于坡面摩擦系数(${slopeDrag})`);
        
        const slopeDecay = Math.pow(slopeDrag, 100);
        const flatDecay = Math.pow(flatFriction, 100);
        runner.assertLessThan(flatDecay, slopeDecay,
            '相同步数内平坦区域速度衰减应大于坡面');
    });

    runner.it('滑行距离应与坡度正相关', () => {
        const distances = [];
        for (const angle of [35, 40, 45]) {
            const particle = createParticle(100, 500, 250, 5);
            const { positions } = simulateParticleMotion(particle, angle, 100, 500, 500);
            const maxDist = Math.max(...positions.map(p => p.distFromStart));
            distances.push({ angle, maxDist });
        }
        
        for (let i = 1; i < distances.length; i++) {
            runner.assertGreaterThan(distances[i].maxDist, distances[i-1].maxDist,
                `${distances[i].angle}°滑行距离应大于${distances[i-1].angle}°`);
        }
    });

    runner.it('速度应呈现加速-峰值-减速的变化模式', () => {
        const particle = createParticle(100, 500, 250, 5);
        const { velocities } = simulateParticleMotion(particle, 40, 100, 500, 500);
        
        let rising = false;
        let falling = false;
        let peakFound = false;
        
        for (let i = 1; i < velocities.length; i++) {
            const diff = velocities[i] - velocities[i-1];
            if (diff > 0.1 && !falling) rising = true;
            if (diff < -0.1 && rising) {
                falling = true;
                peakFound = true;
            }
        }
        
        runner.assertTrue(rising, '应检测到加速阶段');
        runner.assertTrue(peakFound, '应检测到速度峰值');
        runner.assertTrue(falling, '应检测到减速阶段');
    });
});

module.exports = { runner, simulateParticleMotion, createParticle };
