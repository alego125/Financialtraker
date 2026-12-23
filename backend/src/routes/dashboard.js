const router = require('express').Router();
const { getDashboard, getSharedDashboard } = require('../controllers/dashboard.controller');
const { authenticate } = require('../middlewares/auth');
const { getLiquidity } = require('../controllers/liquidity.controller');

router.use(authenticate);
const db=require('../utils/prisma');
const {snapshot}=require('../utils/snapshot');
router.get('/snapshot',async(req,res,next)=>{
  try { res.json(await db.$transaction(tx=>snapshot(tx,req.userId,req.query),{isolationLevel:'RepeatableRead',timeout:20000})); }
  catch(e){next(e);}
});
router.get('/years',async(req,res,next)=>{
  try {
    const first=await db.transaction.findFirst({where:{userId:req.userId},orderBy:{date:'asc'},select:{date:true}});
    const year=require('../utils/liquidity').localDay().getUTCFullYear();
    res.json({first:Math.min(first?.date.getUTCFullYear()??year,year),year});
  } catch(e){next(e);}
});
router.get('/', getDashboard);
router.get('/liquidity', getLiquidity);
router.get('/shared/:partnerId', getSharedDashboard);

module.exports = router;
