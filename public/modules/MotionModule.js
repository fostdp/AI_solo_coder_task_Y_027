const MotionModule = (function() {
    const gravity = 9.81;
    const slopeLength = 600;

    const TerrainType = {
        SLOPE: 'slope',
        TRANSITION: 'transition',
        FLAT: 'flat'
    };

    let simulationState = {
        running: false,
        particles: [],
        branches: [],
        slopeParams: null,
        pathData: [],
        maxVelocity: 0,
        avgVelocity: 0,
        totalDistance: 0,
        currentFrame: 0,
        collisionStats: {
            totalCollisions: 0,
            slopeCollisions: 0,
            transitionCollisions: 0,
            flatCollisions: 0,
            bounces: 0
        }
    };

    const terrainConfig = {
        transitionStart: 550,
        transitionEnd: 600,
        transitionZone: 50,
        restitution: 0.1,
        friction: {
            slope: 0.92,
            transition: 0.90,
            flat: 0.96
        }
    };

    function calculateTerrainHeight(distFromStart, startY, slopeAngle) {
        const angleRad = slopeAngle * Math.PI / 180;
        const slopeY = startY - distFromStart * Math.sin(angleRad);

        if (distFromStart <= terrainConfig.transitionStart) {
            return {
                terrainY: slopeY,
                terrainType: TerrainType.SLOPE,
                normalAngle: Math.PI / 2 - angleRad,
                slopeAngle: slopeAngle
            };
        } else if (distFromStart > terrainConfig.transitionEnd) {
            return {
                terrainY: startY,
                terrainType: TerrainType.FLAT,
                normalAngle: Math.PI / 2,
                slopeAngle: 0
            };
        } else {
            const t = (distFromStart - terrainConfig.transitionStart) / terrainConfig.transitionZone;
            const easeT = t * t * (3 - 2 * t);
            const terrainY = slopeY * (1 - easeT) + startY * easeT;
            const currentSlopeAngle = slopeAngle * (1 - easeT);
            const normalAngle = Math.PI / 2 - currentSlopeAngle * Math.PI / 180;
            
            return {
                terrainY,
                terrainType: TerrainType.TRANSITION,
                normalAngle,
                slopeAngle: currentSlopeAngle,
                transitionProgress: t
            };
        }
    }

    function calculateSurfaceNormal(distFromStart, startY, slopeAngle) {
        const terrain = calculateTerrainHeight(distFromStart, startY, slopeAngle);
        const normalX = -Math.sin(terrain.normalAngle);
        const normalY = -Math.cos(terrain.normalAngle);
        
        return {
            x: normalX,
            y: normalY,
            angle: terrain.normalAngle,
            terrainType: terrain.terrainType
        };
    }

    function detectCollision(particle, terrainY) {
        const penetration = particle.y - terrainY;
        const velocityMag = Math.sqrt(particle.vx * particle.vx + particle.vy * particle.vy);
        const isMovingDown = particle.vy > 0.1;

        if (penetration > 0 && isMovingDown) {
            return {
                collided: true,
                penetration,
                velocityMag,
                approachAngle: Math.atan2(particle.vy, particle.vx)
            };
        }

        if (penetration > particle.size * 0.3) {
            return {
                collided: true,
                penetration,
                velocityMag,
                approachAngle: Math.atan2(particle.vy, particle.vx)
            };
        }

        return { collided: false };
    }

    function resolveCollision(particle, collision, terrain) {
        const { normalX, normalY } = calculateSurfaceNormal(
            terrain.distFromStart, 
            simulationState.slopeParams.startY,
            simulationState.slopeParams.slopeAngle
        );

        const dotProduct = particle.vx * normalX + particle.vy * normalY;

        if (dotProduct < 0) {
            particle.vx -= (1 + terrainConfig.restitution) * dotProduct * normalX;
            particle.vy -= (1 + terrainConfig.restitution) * dotProduct * normalY;
            simulationState.collisionStats.bounces++;
        }

        particle.y = terrain.terrainY - Math.abs(collision.penetration) * 0.5;

        const friction = terrainConfig.friction[terrain.terrainType];
        particle.vx *= friction;
        particle.vy *= 0.1;

        simulationState.collisionStats.totalCollisions++;
        
        switch (terrain.terrainType) {
            case TerrainType.SLOPE:
                simulationState.collisionStats.slopeCollisions++;
                break;
            case TerrainType.TRANSITION:
                simulationState.collisionStats.transitionCollisions++;
                break;
            case TerrainType.FLAT:
                simulationState.collisionStats.flatCollisions++;
                break;
        }
    }

    function enforceTerrainConstraint(particle) {
        const { startX, startY } = simulationState.slopeParams;
        const distFromStart = (particle.x - startX) / Math.cos(simulationState.slopeParams.angleRad);
        const terrain = calculateTerrainHeight(distFromStart, startY, simulationState.slopeParams.slopeAngle);
        terrain.distFromStart = distFromStart;

        const collision = detectCollision(particle, terrain.terrainY);
        
        if (collision.collided) {
            resolveCollision(particle, collision, terrain);
        }

        if (terrain.terrainType === TerrainType.FLAT) {
            const speed = Math.sqrt(particle.vx * particle.vx + particle.vy * particle.vy);
            if (speed < 0.5) {
                particle.stopped = true;
                particle.vx = 0;
                particle.vy = 0;
            }
        }

        return terrain;
    }

    function updateParticlePhysics(particle, deltaTime = 0.016) {
        const { angleRad, startX, startY } = simulationState.slopeParams;

        const gx = gravity * Math.sin(angleRad) * 4;
        const gy = gravity * Math.cos(angleRad) * 0.5;

        particle.vx += gx * deltaTime;
        particle.vy += gy * deltaTime;

        const drag = 0.998;
        particle.vx *= drag;
        particle.vy *= drag;

        particle.x += particle.vx;
        particle.y += particle.vy;

        const terrain = enforceTerrainConstraint(particle);

        if (particle.x > startX + slopeLength + 500 || particle.y > startY + 100) {
            particle.active = false;
        }

        if (particle.x < startX - 50) {
            particle.x = startX - 50;
            particle.vx = Math.abs(particle.vx) * 0.5;
        }

        return terrain;
    }

    function updateBranchPathData(branch) {
        const branchParticles = simulationState.particles.filter(
            p => p.branchId === branch.id && p.active && !p.stopped
        );

        if (branchParticles.length === 0) {
            return;
        }

        const avgX = branchParticles.reduce((sum, p) => sum + p.x, 0) / branchParticles.length;
        const avgY = branchParticles.reduce((sum, p) => sum + p.y, 0) / branchParticles.length;
        const branchMaxVel = Math.max(...branchParticles.map(p => 
            Math.sqrt(p.vx * p.vx + p.vy * p.vy)
        ));
        const branchAvgVel = branchParticles.reduce((sum, p) => 
            sum + Math.sqrt(p.vx * p.vx + p.vy * p.vy), 0
        ) / branchParticles.length;

        branch.maxVelocity = Math.max(branch.maxVelocity, branchMaxVel);
        branch.pathData.push({
            x: avgX,
            y: avgY,
            velocity: branchMaxVel,
            avgVelocity: branchAvgVel,
            branchId: branch.id,
            frame: simulationState.currentFrame,
            particleCount: branchParticles.length
        });
    }

    function updateSimulationFrame() {
        if (!simulationState.running) return false;

        const activeParticles = simulationState.particles.filter(p => p.active && !p.stopped);
        
        activeParticles.forEach(particle => {
            updateParticlePhysics(particle);
        });

        simulationState.branches.forEach(branch => {
            updateBranchPathData(branch);
        });

        if (activeParticles.length > 0) {
            const avgX = activeParticles.reduce((sum, p) => sum + p.x, 0) / activeParticles.length;
            const avgY = activeParticles.reduce((sum, p) => sum + p.y, 0) / activeParticles.length;
            const { startX } = simulationState.slopeParams;
            
            simulationState.totalDistance = Math.max(
                simulationState.totalDistance, 
                (avgX - startX) / 5
            );

            const velocities = activeParticles.map(p => 
                Math.sqrt(p.vx * p.vx + p.vy * p.vy)
            );
            const currentMaxVel = Math.max(...velocities);
            simulationState.maxVelocity = Math.max(simulationState.maxVelocity, currentMaxVel);
            simulationState.avgVelocity = velocities.reduce((a, b) => a + b, 0) / velocities.length;

            simulationState.pathData.push({
                x: avgX,
                y: avgY,
                velocity: currentMaxVel,
                avgVelocity: simulationState.avgVelocity,
                distance: simulationState.totalDistance,
                frame: simulationState.currentFrame,
                activeParticles: activeParticles.length
            });
        }

        simulationState.currentFrame++;

        const allStopped = simulationState.particles.filter(p => p.active).every(p => p.stopped);
        if (allStopped) {
            simulationState.running = false;
            return false;
        }

        return true;
    }

    function initializeSimulation(failureData, startX, startY, slopeAngle) {
        if (!failureData || !failureData.hasFailure) {
            return {
                success: false,
                message: failureData ? failureData.message : '无效的破坏数据'
            };
        }

        simulationState = {
            running: false,
            particles: failureData.particles ? [...failureData.particles] : [],
            branches: failureData.branches ? failureData.branches.map(b => ({
                ...b,
                pathData: [],
                maxVelocity: 0,
                avgVelocity: 0,
                totalDistance: 0
            })) : [],
            slopeParams: {
                startX,
                startY,
                slopeAngle,
                angleRad: slopeAngle * Math.PI / 180
            },
            pathData: [],
            maxVelocity: 0,
            avgVelocity: 0,
            totalDistance: 0,
            currentFrame: 0,
            collisionStats: {
                totalCollisions: 0,
                slopeCollisions: 0,
                transitionCollisions: 0,
                flatCollisions: 0,
                bounces: 0
            },
            triggerPosition: failureData.triggerPosition || 0.7
        };

        return {
            success: true,
            particleCount: simulationState.particles.length,
            branchCount: simulationState.branches.length,
            triggerPosition: simulationState.triggerPosition
        };
    }

    function startSimulation() {
        if (simulationState.particles.length === 0) return false;
        simulationState.running = true;
        return true;
    }

    function stopSimulation() {
        simulationState.running = false;
    }

    function getSimulationState() {
        return {
            running: simulationState.running,
            particles: simulationState.particles,
            branches: simulationState.branches,
            pathData: simulationState.pathData,
            maxVelocity: simulationState.maxVelocity,
            avgVelocity: simulationState.avgVelocity,
            totalDistance: simulationState.totalDistance,
            currentFrame: simulationState.currentFrame,
            triggerPosition: simulationState.triggerPosition,
            collisionStats: simulationState.collisionStats,
            terrainConfig
        };
    }

    function generateSimulationReport() {
        const activeCount = simulationState.particles.filter(p => p.active && !p.stopped).length;
        const stoppedCount = simulationState.particles.filter(p => p.stopped).length;
        
        const branchStats = simulationState.branches.map(b => ({
            id: b.id,
            color: b.color,
            maxVelocity: b.maxVelocity,
            pathLength: b.pathData.length,
            particleCount: simulationState.particles.filter(
                p => p.branchId === b.id
            ).length
        }));

        return {
            totalParticles: simulationState.particles.length,
            activeParticles: activeCount,
            stoppedParticles: stoppedCount,
            totalFrames: simulationState.currentFrame,
            maxVelocity: simulationState.maxVelocity,
            avgVelocity: simulationState.avgVelocity,
            maxDistance: simulationState.totalDistance,
            collisionStats: simulationState.collisionStats,
            branches: branchStats,
            timestamp: new Date().toISOString()
        };
    }

    function getParticleTerrainInfo(particle) {
        const { startX, startY, slopeAngle } = simulationState.slopeParams;
        const distFromStart = (particle.x - startX) / Math.cos(simulationState.slopeParams.angleRad);
        const terrain = calculateTerrainHeight(distFromStart, startY, slopeAngle);
        const normal = calculateSurfaceNormal(distFromStart, startY, slopeAngle);

        return {
            distFromStart,
            ...terrain,
            normal
        };
    }

    return {
        initializeSimulation,
        startSimulation,
        stopSimulation,
        updateSimulationFrame,
        getSimulationState,
        generateSimulationReport,
        calculateTerrainHeight,
        calculateSurfaceNormal,
        detectCollision,
        getParticleTerrainInfo,
        enforceTerrainConstraint,
        TerrainType
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = MotionModule;
}
