const AvalancheSim = (function() {
    let FailureModule, MotionModule;

    function setDependencies(failureMod, motionMod) {
        FailureModule = failureMod;
        MotionModule = motionMod;
    }

    function runFullSimulation(slopeAngle, snowDensity, tempGradient, startX, startY, slopeLength) {
        const failureData = FailureModule.calculateFailureSurface(
            slopeAngle, 
            snowDensity, 
            tempGradient, 
            slopeLength
        );

        if (!failureData.hasFailure) {
            return {
                success: false,
                stage: 'failure',
                message: failureData.message,
                failureData: failureData
            };
        }

        const particleData = FailureModule.generateParticleInitialConditions(
            failureData, 
            startX, 
            startY
        );

        const fullFailureData = {
            ...failureData,
            particles: particleData.particles,
            branches: particleData.branches,
            triggerPosition: particleData.triggerPosition
        };

        const initResult = MotionModule.initializeSimulation(
            fullFailureData,
            startX,
            startY,
            slopeAngle
        );

        if (!initResult.success) {
            return {
                success: false,
                stage: 'motion_init',
                message: initResult.message,
                failureData: failureData
            };
        }

        MotionModule.startSimulation();

        for (let frame = 0; frame < 500; frame++) {
            const continueSim = MotionModule.updateSimulationFrame();
            if (!continueSim) break;
        }

        const finalState = MotionModule.getSimulationState();
        const report = MotionModule.generateSimulationReport();

        return {
            success: true,
            stage: 'complete',
            failureData: failureData,
            particleData: particleData,
            finalState: finalState,
            simulationReport: report
        };
    }

    function getStabilityInfo(slopeAngle, snowDensity, tempGradient) {
        return FailureModule.calculateShearStability(slopeAngle, snowDensity, tempGradient);
    }

    return {
        setDependencies,
        runFullSimulation,
        getStabilityInfo
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = AvalancheSim;
}
