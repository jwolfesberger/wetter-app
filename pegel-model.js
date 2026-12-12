/* Korneuburg only. Frozen 2025 daily-mean model. 200 m³/s bins, monotone
   PAVA, linear interpolation, no extrapolation. Not an official rating curve. */
"use strict";
globalThis.PegelModel=(()=>{
  const knots=[[792,184],[934.5666666666667,199.93333333333334],[1098.63309352518,217.45323741007195],[1277.5555555555557,236.1888888888889],[1492.3255813953488,258.16279069767444],[1698.888888888889,278.85185185185185],[1886.1538461538462,297.46153846153845],[2092.5,317.25],[2307.5,338],[2580,363],[2630,368],[2800,382],[3075,404.5],[3440,434],[4180,488],[4210,493]];
  const metadata=Object.freeze({station:207241,trainingYear:2025,minQ:792,maxQ:4210,validationN:283,validationTotal:344,maeCm:0.33454073866995443,maxErrorCm:4.1081081081081265,referenceMarginCm:5,instantaneousN:1117,instantaneousTotal:1165,instantaneousMaeCm:0.27745284083285715,version:"2025-pava200-v1"});
  function estimate(q){
    if(typeof q!=="number"||!Number.isFinite(q)||q<metadata.minQ||q>metadata.maxQ)return null;
    for(let i=1;i<knots.length;i++)if(q<=knots[i][0]){
      const [x0,y0]=knots[i-1],[x1,y1]=knots[i];
      const value=y0+(q-x0)/(x1-x0)*(y1-y0);
      return {value,low:value-metadata.referenceMarginCm,high:value+metadata.referenceMarginCm,sparse:x1-x0>500};
    }
    return null;
  }
  return Object.freeze({metadata,estimate});
})();