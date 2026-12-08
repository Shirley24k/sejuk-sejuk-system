import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { api } from './routes/api.js';

const app=express();
app.use(helmet());
app.use(cors({origin:(process.env.CLIENT_ORIGIN??'http://localhost:5173').split(',').map(s=>s.trim()),credentials:true}));
app.use(express.json({limit:'1mb'}));
app.get('/health',(_req,res)=>res.json({status:'ok',service:'sejuk-sejuk-api'}));
app.use('/api',api);
app.use((err:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{console.error(err);if(err?.name==='ZodError')return res.status(400).json({error:'Invalid request data.',details:err.issues});const status=Number(err?.status)|| (err?.code==='23505'?409:500);res.status(status).json({error:status>=500?'An unexpected server error occurred.':err.message||'Request failed.'});});
const port=Number(process.env.PORT)||4000;
app.listen(port,()=>console.log(`Sejuk Sejuk API listening on http://localhost:${port}`));
