import numpy as np
from typing import Dict, Tuple

class VolatilityParticleFilter:
    def __init__(self, num_particles: int = 10000):
        self.num_particles = num_particles
        
        # 1. Initialize Particles: Volatility (variance) must be positive.
        self.particles = np.random.uniform(0.01, 0.80, num_particles)
        
        # Initialize uniform statistical weights: 1 / N
        self.weights = np.ones(num_particles) / num_particles
        
        # Hyperparameters for the state evolution
        self.vol_persistence = 0.98  
        self.vol_noise_std = 0.02    
        
        self.last_price = None

    def predict_step(self):
        """System Evolution: Project all 10,000 particles forward in time."""
        noise = np.random.normal(0, self.vol_noise_std, self.num_particles)
        
        # Keep variance strictly bounded above zero
        log_particles = np.log(self.particles)
        updated_log_particles = self.vol_persistence * log_particles + noise
        self.particles = np.exp(updated_log_particles)

    def update_step(self, current_price: float) -> Tuple[float, float]:
        """Bayesian Update Loop: Compares real price returns against our guesses."""
        if self.last_price is None:
            self.last_price = current_price
            return float(np.mean(self.particles)), 0.0
        
        # 1. Calculate the observed log-return
        log_return = np.log(current_price / self.last_price)
        self.last_price = current_price
        
        if log_return == 0:
            return float(np.mean(self.particles)), float(np.percentile(self.particles, 95))

        # 2. Likelihood Calculation (The Math Core)
        variance = self.particles
        likelihood = (1.0 / np.sqrt(2.0 * np.pi * variance)) * np.exp(- (log_return ** 2) / (2.0 * variance))
        
        # 3. Apply Bayes Theorem: Update weights
        self.weights *= likelihood
        
        if np.sum(self.weights) == 0:
            self.weights = np.ones(self.num_particles) / self.num_particles
        else:
            self.weights /= np.sum(self.weights) 

        # 4. Systematic Resampling
        effective_n = 1.0 / np.sum(self.weights ** 2)
        if effective_n < self.num_particles / 2.0:
            indices = np.random.choice(np.arange(self.num_particles), size=self.num_particles, p=self.weights)
            self.particles = self.particles[indices]
            self.weights = np.ones(self.num_particles) / self.num_particles

        # 5. Calculate Metrics
        estimated_vol = float(np.sum(self.particles * self.weights))
        value_at_risk = float(np.percentile(self.particles, 95))
        
        return estimated_vol, value_at_risk