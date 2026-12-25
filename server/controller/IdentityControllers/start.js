import Identity from '../../schema/identitySchema.js';
import Habit from '../../schema/habitSchema.js';
import HabitLog from '../../schema/habitLogSchema.js';
import { identityNameSchema } from '../../validators/identityValidator.js';
import { habitNameSchema } from '../../validators/habitValidator.js';

export const starterSchema = identityNameSchema.extend({habit:habitNameSchema});

export async function start(req,res) {
    const userId = req.user.userId;
    const {habit,...fields} = req.body;
    try {
        const data = await Identity.db.transaction(async session=>{
            const [identity] = await Identity.create([{...fields,userId}],{session});
            const [first] = await Habit.create([{...habit,identityId:identity._id,userId,totalVotes:0}],{session});
            return {identity,habit:first};
        });
        res.status(201).json(data);
    } catch(error) {
        if(error.code!==11000) throw error;
        res.status(409).json({message:'That identity already exists. Choose it from the list.'});
    }
}

export async function journey(req,res){
    const userId = req.user.userId;
    const identityId = req.params.id;
    if(!await Identity.exists({_id:identityId,userId})) return res.status(404).json({message:'Identity not found'});
    const targets=[1,10,25,50,100,250,500,1000];
    // Group before counting milestones to avoid pulling individual logs into the API.
    const groups=await HabitLog.aggregate([
        {$match:{userId:Identity.schema.path('userId').cast(userId),identityId:Identity.schema.path('_id').cast(identityId)}},
        {$group:{_id:'$date',count:{$sum:1}}},
        {$sort:{_id:1}}
    ]);
    let total=0;
    const milestones=[];
    for(const group of groups){
        total+=group.count;
        while(milestones.length<targets.length && targets[milestones.length]<=total){
            milestones.push({votes:targets[milestones.length],date:group._id});
        }
    }
    res.json({total,milestones});
}
