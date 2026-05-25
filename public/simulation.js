const canvas = document.getElementById('simulationCanvas');
const ctx = canvas.getContext('2d');

let params = {
    slopeAngle: 35,
    snowDensity: 250,
    tempGradient: 8
};

let simulation = {
    running: false,
    failureData: null,
    particleData: null,
    animationId: null
};

const slopeLength = 600;
const snowHeight = 40;
const startX = 100;
const startY = canvas.height - 100;

function init() {
    setupEventListeners();
    updateParams();
    drawSlope();
    calculateStabilityDisplay();
    loadRecords();
}

function setupEventListeners() {
    document.getElementById('slopeAngle').addEventListener('input', (e) => {
        params.slopeAngle = parseFloat(e.target.value);
        document.getElementById('slopeAngleValue').textContent = params.slopeAngle + '°';
        updateParams();
    });

    document.getElementById('snowDensity').addEventListener('input', (e) => {
        params.snowDensity = parseFloat(e.target.value);
        document.getElementById('snowDensityValue').textContent = params.snowDensity;
        updateParams();
    });

    document.getElementById('tempGradient').addEventListener('input', (e) => {
        params.tempGradient = parseFloat(e.target.value);
        document.getElementById('tempGradientValue').textContent = params.tempGradient;
        updateParams();
    });

    document.getElementById('startBtn').addEventListener('click', startSimulation);
    document.getElementById('resetBtn').addEventListener('click', resetSimulation);
    document.getElementById('saveBtn').addEventListener('click', saveRecord);
}

function updateParams() {
    if (!simulation.running) {
        drawSlope();
        calculateStabilityDisplay();
    }
}

function calculateStabilityDisplay() {
    const stability = FailureModule.calculateShearStability(
        params.slopeAngle,
        params.snowDensity,
        params.tempGradient
    );
    
    document.getElementById('stabilityFactor').textContent = 
        stability.stabilityFactor === Infinity ? '∞' : stability.stabilityFactor.toFixed(2);
    document.getElementById('shearStress').textContent = stability.shearStress.toFixed(3);
    document.getElementById('shearStrength').textContent = 
        stability.shearStrength === Infinity ? '∞' : stability.shearStrength.toFixed(3);
    
    return stability;
}

function getSlopePoints() {
    const angleRad = params.slopeAngle * Math.PI / 180;
    const endX = startX + slopeLength * Math.cos(angleRad);
    const endY = startY - slopeLength * Math.sin(angleRad);
    
    return { startX, startY, endX, endY, angleRad };
}

function drawSlope() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const { startX, startY, endX, endY, angleRad } = getSlopePoints();
    
    ctx.fillStyle = '#4a5568';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.lineTo(canvas.width, endY);
    ctx.lineTo(canvas.width, startY);
    ctx.lineTo(startX, startY);
    ctx.closePath();
    ctx.fill();
    
    ctx.strokeStyle = '#2d3748';
    ctx.lineWidth = 1;
    for (let i = 0; i <= slopeLength; i += 30) {
        const x = startX + i * Math.cos(angleRad);
        const y = startY - i * Math.sin(angleRad);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, startY);
        ctx.stroke();
    }
    
    const snowOffset = snowHeight;
    const snowStartX = startX - snowOffset * Math.sin(angleRad);
    const snowStartY = startY - snowOffset * Math.cos(angleRad);
    const snowEndX = endX - snowOffset * Math.sin(angleRad);
    const snowEndY = endY - snowOffset * Math.cos(angleRad);
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(snowStartX, snowStartY);
    ctx.lineTo(snowEndX, snowEndY);
    ctx.lineTo(endX, endY);
    ctx.closePath();
    ctx.fill();
    
    ctx.fillStyle = 'rgba(135, 206, 235, 0.3)';
    for (let i = 0; i < 50; i++) {
        const t = Math.random();
        const x = startX + (snowEndX - snowStartX) * t + (Math.random() - 0.5) * 20;
        const y = snowStartY + (snowEndY - snowStartY) * t + (Math.random() - 0.5) * 10;
        ctx.beginPath();
        ctx.arc(x, y, Math.random() * 3 + 1, 0, Math.PI * 2);
        ctx.fill();
    }
    
    const stability = FailureModule.calculateShearStability(
        params.slopeAngle, params.snowDensity, params.tempGradient
    );
    const riskLevel = stability.isStable ? 'low' : 'high';
    
    let gradient = ctx.createLinearGradient(snowStartX, snowStartY, snowEndX, snowEndY);
    if (riskLevel === 'high') {
        gradient.addColorStop(0, 'rgba(255, 107, 107, 0.4)');
        gradient.addColorStop(1, 'rgba(255, 107, 107, 0.2)');
    } else {
        gradient.addColorStop(0, 'rgba(107, 207, 107, 0.3)');
        gradient.addColorStop(1, 'rgba(107, 207, 107, 0.1)');
    }
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(snowStartX, snowStartY);
    ctx.lineTo(snowEndX, snowEndY);
    ctx.lineTo(endX, endY);
    ctx.closePath();
    ctx.fill();
    
    if (simulation.failureData && simulation.failureData.hasFailure) {
        const triggerDist = simulation.failureData.failureSurface.startDistance;
        const triggerX = startX + triggerDist * Math.cos(angleRad);
        const triggerY = startY - triggerDist * Math.sin(angleRad);
        
        ctx.fillStyle = '#ff6b6b';
        ctx.beginPath();
        ctx.arc(triggerX, triggerY - 20, 8, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(triggerX, triggerY - 12);
        ctx.lineTo(triggerX, triggerY + 12);
        ctx.stroke();
        
        ctx.fillStyle = '#ff6b6b';
        ctx.font = '12px Microsoft YaHei';
        ctx.fillText('破裂起点', triggerX - 20, triggerY - 30);
    }
    
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px Microsoft YaHei';
    ctx.fillText('山坡顶部', endX - 40, endY - 30);
    ctx.fillText('坡底平坦区', startX + 550, startY + 30);
    ctx.fillText(`角度: ${params.slopeAngle}°`, (startX + endX) / 2, (startY + endY) / 2 - 50);
    
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.moveTo(startX + 550, startY);
    ctx.lineTo(startX + 550, startY - 50);
    ctx.stroke();
    ctx.setLineDash([]);
}

async function startSimulation() {
    if (simulation.running) return;
    
    const stability = FailureModule.calculateShearStability(
        params.slopeAngle, params.snowDensity, params.tempGradient
    );
    
    if (stability.isStable) {
        alert('当前条件下雪层稳定！请增加坡度或温度梯度来降低稳定性。');
        return;
    }
    
    console.log('[破坏阶段] 开始计算破裂面...');
    simulation.failureData = FailureModule.calculateFailureSurface(
        params.slopeAngle, params.snowDensity, params.tempGradient, slopeLength
    );
    
    console.log('[破坏阶段] 破裂面:', {
        起始位置: simulation.failureData.failureSurface.startDistance.toFixed(1),
        结束位置: simulation.failureData.failureSurface.endDistance.toFixed(1),
        释放质量: simulation.failureData.releasedSnow.totalMass.toFixed(0) + ' kg'
    });
    
    simulation.particleData = FailureModule.generateParticleInitialConditions(
        simulation.failureData, startX, startY
    );
    
    console.log('[粒子生成] 生成粒子:', simulation.particleData.totalParticles, '个');
    console.log('[粒子生成] 分支数量:', simulation.particleData.branchCount);
    
    const initResult = MotionModule.initializeSimulation(
        {
            ...simulation.failureData,
            particles: simulation.particleData.particles,
            branches: simulation.particleData.branches,
            triggerPosition: simulation.particleData.triggerPosition
        },
        startX,
        startY,
        params.slopeAngle
    );
    
    if (!initResult.success) {
        alert('运动模块初始化失败: ' + initResult.message);
        return;
    }
    
    console.log('[运动阶段] 初始化成功，开始模拟...');
    simulation.running = true;
    
    MotionModule.startSimulation();
    animate();
}

function animate() {
    if (!simulation.running) return;
    
    const continueSim = MotionModule.updateSimulationFrame();
    const state = MotionModule.getSimulationState();
    
    document.getElementById('avalancheSpeed').textContent = state.maxVelocity.toFixed(1);
    document.getElementById('avalancheDistance').textContent = state.totalDistance.toFixed(1);
    
    drawSlope();
    drawAvalanche(state);
    
    if (continueSim) {
        simulation.animationId = requestAnimationFrame(animate);
    } else {
        simulation.running = false;
        const report = MotionModule.generateSimulationReport();
        console.log('[模拟完成] 最终报告:', report);
    }
}

function drawAvalanche(state) {
    state.branches.forEach(branch => {
        if (branch.pathData.length > 1) {
            ctx.strokeStyle = branch.color.replace(')', ', 0.7)').replace('hsl', 'hsla');
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(branch.pathData[0].x, branch.pathData[0].y);
            for (let i = 1; i < branch.pathData.length; i++) {
                ctx.lineTo(branch.pathData[i].x, branch.pathData[i].y);
            }
            ctx.stroke();
        }
    });
    
    state.particles.forEach(particle => {
        if (!particle.active) return;
        
        const alpha = particle.stopped ? 0.5 : 0.9;
        const branch = state.branches[particle.branchId];
        const color = branch ? branch.color : 'hsl(180, 80%, 60%)';
        const rgbaColor = color.replace(')', `, ${alpha})`).replace('hsl', 'hsla');
        
        ctx.fillStyle = rgbaColor;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
        
        if (!particle.stopped) {
            ctx.fillStyle = 'rgba(135, 206, 235, 0.3)';
            ctx.beginPath();
            ctx.arc(particle.x - particle.vx * 2, particle.y - particle.vy * 2, particle.size * 0.7, 0, Math.PI * 2);
            ctx.fill();
        }
    });
    
    state.branches.forEach(branch => {
        if (branch.pathData.length > 0) {
            const lastPoint = branch.pathData[branch.pathData.length - 1];
            ctx.fillStyle = branch.color;
            ctx.beginPath();
            ctx.arc(lastPoint.x, lastPoint.y, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 10px Microsoft YaHei';
            ctx.fillText(`分支${branch.id + 1}`, lastPoint.x + 15, lastPoint.y + 4);
            ctx.font = '9px Microsoft YaHei';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
            ctx.fillText(`${branch.maxVelocity.toFixed(1)}m/s`, lastPoint.x + 15, lastPoint.y + 16);
        }
    });
}

function resetSimulation() {
    simulation.running = false;
    simulation.failureData = null;
    simulation.particleData = null;
    
    if (simulation.animationId) {
        cancelAnimationFrame(simulation.animationId);
    }
    
    document.getElementById('avalancheSpeed').textContent = '0';
    document.getElementById('avalancheDistance').textContent = '0';
    
    drawSlope();
}

async function saveRecord() {
    const state = MotionModule.getSimulationState();
    if (state.pathData.length === 0) {
        alert('请先运行一次模拟！');
        return;
    }
    
    try {
        const stability = FailureModule.calculateShearStability(
            params.slopeAngle, params.snowDensity, params.tempGradient
        );
        
        const paramRes = await fetch('/api/params', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                slope_angle: params.slopeAngle,
                snow_density: params.snowDensity,
                temp_gradient: params.tempGradient,
                stability_factor: stability.stabilityFactor === Infinity ? null : stability.stabilityFactor,
                critical_angle: null
            })
        });
        
        const paramData = await paramRes.json();
        
        const report = MotionModule.generateSimulationReport();
        const branchData = state.branches.map(branch => ({
            id: branch.id,
            branch_index: branch.id,
            color: branch.color,
            maxVelocity: branch.maxVelocity,
            avg_velocity: branch.avgVelocity || 0,
            travel_distance: branch.totalDistance || 0,
            particle_count: branch.pathData.length > 0 ? 
                branch.pathData[branch.pathData.length - 1].particleCount : 0,
            pathData: branch.pathData
        }));
        
        const failureSurface = simulation.failureData ? {
            startDistance: simulation.failureData.failureSurface.startDistance,
            endDistance: simulation.failureData.failureSurface.endDistance,
            totalLength: simulation.failureData.failureSurface.totalLength,
            releasedMass: simulation.failureData.releasedSnow.totalMass,
            releasedVolume: simulation.failureData.releasedSnow.volume,
            segmentCount: simulation.failureData.failureSurface.segments.length,
            segmentData: simulation.failureData.failureSurface.segments
        } : null;
        
        const recordRes = await fetch('/api/records', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                slope_param_id: paramData.id,
                trigger_position: state.triggerPosition,
                distance: state.totalDistance,
                max_velocity: state.maxVelocity,
                avg_velocity: state.avgVelocity,
                total_frames: state.currentFrame,
                total_particles: state.particles.length,
                stopped_particles: state.particles.filter(p => p.stopped).length,
                path_data: state.pathData,
                branches: branchData,
                simulation_report: report,
                failure_surface: failureSurface
            })
        });
        
        const result = await recordRes.json();
        
        alert(`记录保存成功！\n记录ID: ${result.id}\n分支数量: ${result.branches_saved}\n包含破裂面数据: ${result.has_failure_surface ? '是' : '否'}`);
        loadRecords();
    } catch (error) {
        console.error('保存失败:', error);
        alert('保存失败，请检查服务器是否运行。');
    }
}

async function loadRecords() {
    try {
        const res = await fetch('/api/records');
        const records = await res.json();
        
        const recordsList = document.getElementById('recordsList');
        
        if (records.length === 0) {
            recordsList.innerHTML = '<p style="color: #888; text-align: center;">暂无记录</p>';
            return;
        }
        
        recordsList.innerHTML = records.map(record => {
            return `
            <div class="record-item">
                <p><strong>角度:</strong> ${record.slope_angle}° | <strong>密度:</strong> ${record.snow_density} kg/m³</p>
                <p><strong>最大速度:</strong> ${record.max_velocity.toFixed(1)} m/s</p>
                <p><strong>滑行距离:</strong> ${record.total_distance.toFixed(1)} m</p>
                ${record.branch_count ? `<p><strong>雪崩分支:</strong> ${record.branch_count} 条</p>` : ''}
                <p><strong>轨迹点:</strong> ${Array.isArray(record.path_data) ? record.path_data.length : (record.path_data ? JSON.parse(record.path_data).length : '未知')} 个</p>
                <p style="color: #888; font-size: 11px;">${new Date(record.created_at).toLocaleString()}</p>
            </div>
        `}).join('');
    } catch (error) {
        console.error('加载记录失败:', error);
    }
}

document.addEventListener('DOMContentLoaded', init);
